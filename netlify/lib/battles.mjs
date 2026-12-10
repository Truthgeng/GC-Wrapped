import Anthropic from "@anthropic-ai/sdk";
import crypto from "node:crypto";
import { battleRounds } from "./score.mjs";
import { displayName } from "./ranks.mjs";
import { allowAI } from "./limits.mjs";

const MODEL = process.env.WRAP_MODEL || "claude-haiku-5-5";
export const parse = v => (typeof v === "string" ? JSON.parse(v) : v);
const CLASS_NAME = { small: "Small", mid: "Mid", large: "Large" };

const COMMENTARY_TOOL = {
  name: "call_the_fight",
  description: "Commentary for a battle between two group chats.",
  input_schema: {
    type: "object",
    properties: {
      title: { type: "string", description: "Fight poster title, max 60 chars" },
      intro: { type: "string", description: "One line setting up the fight, max 140 chars" },
      roundLines: { type: "array", items: { type: "string" }, description: "One short line per round, in order, max 100 characters each" },
      verdict: { type: "string", description: "Two sentences calling the result, max 240 chars" },
    },
    required: ["title", "intro", "roundLines", "verdict"],
  },
};

export async function commentate(a, b, result) {
  const anthropic = new Anthropic();
  const msg = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 1200,
    system: `You are a hype ring announcer calling a battle between two Telegram group chats, using only the numbers given.
Rules: use the two group names exactly as given and no other names. Never invent numbers. Playful trash talk, never cruel.
Plain words, no em dashes, no hashtags. The winner is already decided: call it as given.`,
    tools: [COMMENTARY_TOOL],
    tool_choice: { type: "tool", name: "call_the_fight" },
    messages: [{ role: "user", content: JSON.stringify({ a, b, rounds: result.rounds, roundsWon: { [a.name]: result.aWins, [b.name]: result.bWins }, winner: result.winnerName || "draw" }) }],
  });
  const use = msg.content.find(c => c.type === "tool_use");
  if (!use) throw new Error("no commentary");
  // trim long lines at a word, never mid-word
  const s = (v, n) => {
    if (typeof v !== "string") return "";
    const t = v.replace(/\s*[—–]\s*/g, ", ").trim();
    return t.length <= n ? t : t.slice(0, t.lastIndexOf(" ", n)).replace(/[,;:]$/, "") + ".";
  };
  const i = use.input;
  return { title: s(i.title, 70), intro: s(i.intro, 160), roundLines: (i.roundLines || []).slice(0, result.rounds.length).map(l => s(l, 170)), verdict: s(i.verdict, 260), model: MODEL };
}

export function fallbackCommentary(a, b, result) {
  return {
    title: `${a.name} vs ${b.name}`,
    intro: `A ${CLASS_NAME[a.cls] || ""} group takes on a ${CLASS_NAME[b.cls] || ""} group, seven rounds, no mercy.`,
    roundLines: result.rounds.map(r => r.winner === "draw" ? `${r.name} ends level.` : `${r.winner === "a" ? a.name : b.name} takes ${r.name.toLowerCase()}.`),
    verdict: result.winnerName ? `${result.winnerName} wins ${Math.max(result.aWins, result.bWins)} rounds to ${Math.min(result.aWins, result.bWins)}.` : `It ends in a draw.`,
    model: null,
  };
}

export const side = r => ({ name: displayName(r), codename: !r.show_name, cls: r.weight_class, score: r.score, wins: r.wins, losses: r.losses, members: r.members, messages: r.messages, recapId: r.show_name ? r.id : null, pid: r.public_id });


// Fight two listed groups. Rounds are decided from saved numbers right away;
// the AI commentary is written later, the first time someone opens the battle.
export async function createBattle(db, mine, opp) {
  const pairKey = [mine.id, opp.id].sort().join(":");
  const existing = await db.sql`SELECT id, a_id, winner_id FROM battles WHERE pair_key = ${pairKey}`;
  if (existing.length) {
    const e = existing[0];
    return { id: e.id, existing: true, result: !e.winner_id ? "draw" : e.winner_id === mine.id ? "win" : "loss" };
  }
  const result = battleRounds(parse(mine.stats), parse(opp.stats));
  const winner = result.aWins > result.bWins ? "a" : result.bWins > result.aWins ? "b"
    : (mine.score || 0) > (opp.score || 0) ? "a" : (opp.score || 0) > (mine.score || 0) ? "b" : "draw";
  const winnerId = winner === "a" ? mine.id : winner === "b" ? opp.id : null;
  const bid = crypto.randomBytes(6).toString("base64url");
  const ins = await db.sql`INSERT INTO battles (id, a_id, b_id, pair_key, winner_id, a_rounds, b_rounds, rounds, commentary)
    VALUES (${bid}, ${mine.id}, ${opp.id}, ${pairKey}, ${winnerId}, ${result.aWins}, ${result.bWins}, ${JSON.stringify(result.rounds)}::jsonb, ${"{}"}::jsonb)
    ON CONFLICT (pair_key) DO NOTHING RETURNING id`;
  if (!ins.length) return createBattle(db, mine, opp);
  if (winnerId) {
    await db.sql`UPDATE recaps SET wins = wins + 1 WHERE id = ${winnerId}`;
    await db.sql`UPDATE recaps SET losses = losses + 1 WHERE id = ${winnerId === mine.id ? opp.id : mine.id}`;
  }
  return { id: bid, existing: false, result: winner === "a" ? "win" : winner === "b" ? "loss" : "draw" };
}

const MAX_FIGHTS = 5;
// A newly listed group fights up its weight class: nearest group above first, climbing while it wins.
// If nobody is above it, it defends against the nearest group below.
export async function runLadder(db, id) {
  const me = (await db.sql`SELECT * FROM recaps WHERE id = ${id} AND listed`)[0];
  if (!me) return [];
  const rivals = await db.sql`SELECT * FROM recaps WHERE listed AND NOT is_sample AND weight_class = ${me.weight_class} AND id <> ${id} ORDER BY score ASC NULLS FIRST, listed_at DESC`;
  const myScore = me.score || 0;
  let queue = rivals.filter(r => (r.score || 0) >= myScore);
  if (!queue.length) queue = rivals.filter(r => (r.score || 0) < myScore).slice(-1);
  const out = [];
  for (const opp of queue.slice(0, MAX_FIGHTS)) {
    const b = await createBattle(db, me, opp);
    out.push({ id: b.id, opponent: displayName(opp), result: b.result });
    if (b.result !== "win") break;
  }
  return out;
}

// Writes the AI commentary once, then keeps it.
export async function ensureCommentary(db, battle, A, B) {
  const c = parse(battle.commentary) || {};
  if (c.verdict) return c;
  const a = side(A), b = side(B);
  const winnerName = battle.winner_id === A.id ? a.name : battle.winner_id === B.id ? b.name : null;
  const result = { rounds: parse(battle.rounds), aWins: battle.a_rounds, bWins: battle.b_rounds, winnerName };
  // Site-wide cap on commentary calls; past it, battles still show with plain commentary
  try { if (!(await allowAI(db, "site", "commentary", 40, 40))) return fallbackCommentary(a, b, result); } catch { }
  let commentary;
  try { commentary = await commentate({ name: a.name, cls: a.cls, score: a.score, members: a.members }, { name: b.name, cls: b.cls, score: b.score, members: b.members }, result); }
  catch (e) { console.error("commentary failed", e.message); return fallbackCommentary(a, b, result); }
  await db.sql`UPDATE battles SET commentary = ${JSON.stringify(commentary)}::jsonb WHERE id = ${battle.id}`;
  return commentary;
}
