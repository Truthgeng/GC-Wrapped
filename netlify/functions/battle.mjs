import Anthropic from "@anthropic-ai/sdk";
import { getDatabase } from "@netlify/database";
import crypto from "node:crypto";
import { battleRounds } from "../lib/score.mjs";
import { displayName } from "../lib/ranks.mjs";

const MODEL = process.env.WRAP_MODEL || "claude-haiku-5-5";
const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const parse = v => (typeof v === "string" ? JSON.parse(v) : v);
const json = (b, status = 200) => Response.json(b, { status, headers: { "cache-control": "no-store" } });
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

async function commentate(a, b, result) {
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

function fallbackCommentary(a, b, result) {
  return {
    title: `${a.name} vs ${b.name}`,
    intro: `A ${CLASS_NAME[a.cls] || ""} group takes on a ${CLASS_NAME[b.cls] || ""} group, seven rounds, no mercy.`,
    roundLines: result.rounds.map(r => r.winner === "draw" ? `${r.name} ends level.` : `${r.winner === "a" ? a.name : b.name} takes ${r.name.toLowerCase()}.`),
    verdict: result.winnerName ? `${result.winnerName} wins ${Math.max(result.aWins, result.bWins)} rounds to ${Math.min(result.aWins, result.bWins)}.` : `It ends in a draw.`,
    model: null,
  };
}

const side = r => ({ name: displayName(r), codename: !r.show_name, cls: r.weight_class, score: r.score, wins: r.wins, losses: r.losses, members: r.members, messages: r.messages, recapId: r.show_name ? r.id : null, pid: r.public_id });

export default async (req, context) => {
  const db = getDatabase();

  if (req.method === "GET") {
    const id = context.params?.id;
    if (id === "for") {
      // Battles a group has fought, by its public id
      const pid = new URL(req.url).searchParams.get("pid") || "";
      const rows = await db.sql`SELECT b.id, b.winner_id, b.created_at, ra.public_id AS a_pid, rb.public_id AS b_pid,
          ra.group_name AS a_group, ra.codename AS a_code, ra.show_name AS a_show, rb.group_name AS b_group, rb.codename AS b_code, rb.show_name AS b_show, b.a_id, b.b_id
        FROM battles b JOIN recaps ra ON ra.id = b.a_id JOIN recaps rb ON rb.id = b.b_id
        WHERE ra.public_id = ${pid} OR rb.public_id = ${pid} ORDER BY b.created_at DESC LIMIT 10`;
      return json({ battles: rows.map(r => {
        const mine = r.a_pid === pid;
        const opp = mine ? { group_name: r.b_group, codename: r.b_code, show_name: r.b_show } : { group_name: r.a_group, codename: r.a_code, show_name: r.a_show };
        const myId = mine ? r.a_id : r.b_id;
        return { id: r.id, opponent: displayName(opp), result: !r.winner_id ? "draw" : r.winner_id === myId ? "win" : "loss" };
      }) });
    }
    if (!/^[A-Za-z0-9_-]{4,20}$/.test(id || "")) return json({ error: "Not found" }, 404);
    const rows = await db.sql`UPDATE battles SET views = views + 1 WHERE id = ${id} RETURNING *`;
    if (!rows.length) return json({ error: "This battle doesn't exist." }, 404);
    const b = rows[0];
    const sides = await db.sql`SELECT id, public_id, group_name, codename, show_name, weight_class, score, wins, losses, members, messages FROM recaps WHERE id IN (${b.a_id}, ${b.b_id})`;
    const A = sides.find(s => s.id === b.a_id), B = sides.find(s => s.id === b.b_id);
    return json({
      id: b.id, a: side(A), b: side(B), winner: b.winner_id === b.a_id ? "a" : b.winner_id === b.b_id ? "b" : "draw",
      aRounds: b.a_rounds, bRounds: b.b_rounds, rounds: parse(b.rounds), commentary: parse(b.commentary), views: b.views, createdAt: b.created_at,
    });
  }

  if (req.method === "POST") {
    let body;
    try { body = await req.json(); } catch { return json({ error: "Bad JSON." }, 400); }
    const { id, owner, opponent } = body || {};
    if (typeof id !== "string" || typeof owner !== "string" || typeof opponent !== "string") return json({ error: "Missing details." }, 400);

    const mine = (await db.sql`SELECT * FROM recaps WHERE id = ${id}`)[0];
    if (!mine) return json({ error: "Recap not found." }, 404);
    if (!mine.owner_hash || mine.owner_hash !== sha(owner)) return json({ error: "Only the person who made this recap can start a battle." }, 403);
    if (!mine.listed) return json({ error: "Add your group to the leaderboard first." }, 400);
    const opp = (await db.sql`SELECT * FROM recaps WHERE public_id = ${opponent} AND listed`)[0];
    if (!opp) return json({ error: "That group isn't on the leaderboard anymore." }, 404);
    if (opp.id === mine.id) return json({ error: "A group can't battle itself." }, 400);

    const pairKey = [mine.id, opp.id].sort().join(":");
    const existing = await db.sql`SELECT id FROM battles WHERE pair_key = ${pairKey}`;
    if (existing.length) return json({ id: existing[0].id, existing: true });

    const result = battleRounds(parse(mine.stats), parse(opp.stats));
    let winner = result.aWins > result.bWins ? "a" : result.bWins > result.aWins ? "b" : (mine.score || 0) > (opp.score || 0) ? "a" : (opp.score || 0) > (mine.score || 0) ? "b" : "draw";
    const a = side(mine), b = side(opp);
    result.winnerName = winner === "a" ? a.name : winner === "b" ? b.name : null;

    let commentary;
    try { commentary = await commentate({ name: a.name, cls: a.cls, score: a.score, members: a.members }, { name: b.name, cls: b.cls, score: b.score, members: b.members }, result); }
    catch (e) { console.error("commentary failed", e.message); commentary = fallbackCommentary(a, b, result); }

    const bid = crypto.randomBytes(6).toString("base64url");
    const winnerId = winner === "a" ? mine.id : winner === "b" ? opp.id : null;
    const ins = await db.sql`INSERT INTO battles (id, a_id, b_id, pair_key, winner_id, a_rounds, b_rounds, rounds, commentary)
      VALUES (${bid}, ${mine.id}, ${opp.id}, ${pairKey}, ${winnerId}, ${result.aWins}, ${result.bWins}, ${JSON.stringify(result.rounds)}::jsonb, ${JSON.stringify(commentary)}::jsonb)
      ON CONFLICT (pair_key) DO NOTHING RETURNING id`;
    if (!ins.length) {
      const ex = await db.sql`SELECT id FROM battles WHERE pair_key = ${pairKey}`;
      return json({ id: ex[0].id, existing: true });
    }
    if (winnerId) {
      const loserId = winnerId === mine.id ? opp.id : mine.id;
      await db.sql`UPDATE recaps SET wins = wins + 1 WHERE id = ${winnerId}`;
      await db.sql`UPDATE recaps SET losses = losses + 1 WHERE id = ${loserId}`;
    }
    return json({ id: bid, existing: false });
  }

  return json({ error: "Method not allowed." }, 405);
};

export const config = { path: ["/api/battle", "/api/battle/:id"], method: ["GET", "POST"] };
