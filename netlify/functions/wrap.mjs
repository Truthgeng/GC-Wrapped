import Anthropic from "@anthropic-ai/sdk";
import { getDatabase } from "@netlify/database";
import crypto from "node:crypto";
import { computeScore, fallbackCodename } from "../lib/score.mjs";
import { allowAI } from "../lib/limits.mjs";

const MODEL = process.env.WRAP_MODEL || "claude-haiku-5-5";
const MAX_BODY = 300_000;

const SYSTEM = `You write the "year wrapped" for a Telegram community, like a sharp, funny friend who read every message.
You get computed stats (exact numbers, already correct) and a small sample of real messages.
Rules:
- Only use member names that appear in the stats.topMembers list or stats.superlatives. Never invent people.
- Never invent numbers. If you mention a number, it must come from the stats.
- Be specific to what the messages actually say. Inside jokes beat generic hype.
- Playful roast energy, never cruel. No slurs, nothing about anyone's body, religion, ethnicity or private life.
- Plain words. No em dashes. No hashtags. No words like "vibrant", "tapestry", "journey", "testament".
- Keep every string short enough to fit on a phone card.
Return ONLY valid JSON, no markdown fences, with this exact shape:
{
 "headline": "one line verdict on the group's year, max 90 chars",
 "personality": "2 sentences on what kind of group this is, max 260 chars",
 "busiestDayReason": "why the busiest day blew up, based on its messages, max 140 chars",
 "chapters": [ {"months": "Jan to Mar", "title": "max 5 words", "line": "max 110 chars"} ],
 "awards": [ {"title": "funny award name, max 5 words", "winner": "exact member name", "reason": "max 110 chars"} ],
 "topQuestions": ["the 5 most asked questions, rewritten as one clean question each, max 70 chars"],
 "insideJokes": ["3 recurring bits or phrases from the chat, max 80 chars each"],
 "prediction": "one cheeky prediction for next year, max 120 chars",
 "codename": "an anonymous 2 to 4 word nickname for the group based on its vibe, like The Midnight Degens. It must not contain the group name, the project or token name, or any member name"
}
Give 4 chapters covering the year in order, and exactly 6 awards. Every award must go to a different person: never give one person two awards. Spread them across the top members and superlatives, not just the most active member.`;

const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const newId = () => crypto.randomBytes(6).toString("base64url");

function parseJson(text) {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  return JSON.parse(t.slice(a, b + 1));
}

function safeCodename(raw, stats, names) {
  const c = typeof raw === "string" ? raw.replace(/[^\p{L}\p{N} '&-]/gu, "").trim().slice(0, 40) : "";
  const low = c.toLowerCase();
  const groupWords = String(stats.group?.name || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3 && !["community", "group", "official", "chat"].includes(w));
  const leaks = groupWords.some(w => low.includes(w)) || [...names].some(n => n && n.length > 2 && low.includes(n.toLowerCase().split(/[^\p{L}\p{N}]+/u)[0]));
  return c.split(/\s+/).length >= 2 && !leaks ? c : null;
}

function clean(ai, stats) {
  const names = new Set([
    ...stats.topMembers.map(m => m.name),
    ...Object.values(stats.superlatives || {}).filter(Boolean).map(s => s.name),
  ]);
  const s = (v, n) => (typeof v === "string" ? v.replace(/\s*[\u2014\u2013]\s*/g, ", ").slice(0, n) : "");
  return {
    headline: s(ai.headline, 120),
    personality: s(ai.personality, 320),
    busiestDayReason: s(ai.busiestDayReason, 180),
    chapters: (ai.chapters || []).slice(0, 4).map(c => ({ months: s(c.months, 24), title: s(c.title, 48), line: s(c.line, 140) })),
    awards: (ai.awards || []).filter((a, i, all) => names.has(a.winner) && all.findIndex(b => b.winner === a.winner) === i).slice(0, 6)
      .map(a => ({ title: s(a.title, 48), winner: a.winner, reason: s(a.reason, 140) })),
    topQuestions: (ai.topQuestions || []).slice(0, 5).map(q => s(q, 90)),
    insideJokes: (ai.insideJokes || []).slice(0, 3).map(q => s(q, 100)),
    prediction: s(ai.prediction, 150).replace(/^\s*next year[:,]?\s*/i, "").replace(/^./, c => c.toUpperCase()),
    codename: safeCodename(ai.codename, stats, names),
    model: MODEL,
  };
}

const RECAP_TOOL = {
  name: "write_recap",
  description: "Return the finished year-wrapped recap for this group.",
  input_schema: {
    type: "object",
    properties: {
      headline: { type: "string" },
      personality: { type: "string" },
      busiestDayReason: { type: "string" },
      chapters: { type: "array", items: { type: "object", properties: { months: { type: "string" }, title: { type: "string" }, line: { type: "string" } }, required: ["months", "title", "line"] } },
      awards: { type: "array", items: { type: "object", properties: { title: { type: "string" }, winner: { type: "string" }, reason: { type: "string" } }, required: ["title", "winner", "reason"] } },
      topQuestions: { type: "array", items: { type: "string" } },
      insideJokes: { type: "array", items: { type: "string" } },
      prediction: { type: "string" },
      codename: { type: "string" },
    },
    required: ["headline", "personality", "busiestDayReason", "chapters", "awards", "topQuestions", "insideJokes", "prediction", "codename"],
  },
};

async function writeRecap(stats, samples) {
  const anthropic = new Anthropic();
  const msg = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 4000,
    system: SYSTEM.replace(/Return ONLY valid JSON[\s\S]*?with this exact shape:/, "Call the write_recap tool with these fields:"),
    tools: [RECAP_TOOL],
    tool_choice: { type: "tool", name: "write_recap" },
    messages: [{ role: "user", content: JSON.stringify({ stats, samples }) }],
  });
  const use = msg.content.find(c => c.type === "tool_use");
  if (use && use.input && use.input.headline) return clean(use.input, stats);
  const text = msg.content.filter(c => c.type === "text").map(c => c.text).join("");
  try { return clean(parseJson(text), stats); }
  catch (e) {
    console.error("unparsed reply", msg.stop_reason, JSON.stringify(msg.content).slice(0, 800));
    throw e;
  }
}

const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export default async (req, context) => {
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: "Payload too large." }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: "Bad JSON." }, 400); }
  const { stats, samples } = body || {};
  if (!stats || !Array.isArray(stats.topMembers) || !samples) return json({ error: "Missing stats or samples." }, 400);

  // Basic sanity checks, since stats are counted in the browser
  const t = stats.totals || {};
  const n = v => (Number.isFinite(+v) ? Math.max(0, Math.round(+v)) : -1);
  const messages = n(t.messages), members = n(t.members), busiest = n(stats.busiestDay?.count);
  if (messages < 30 || messages > 20_000_000 || members < 1 || members > messages || busiest > messages || stats.topMembers.length > 10)
    return json({ error: "These stats don't look like a real export." }, 400);
  const perDay = Math.min(+stats.perDay || 0, messages);

  const statsText = JSON.stringify(stats);
  const hash = sha("recap-v2:" + statsText); // bump the tag when the prompt changes

  let db = null;
  try { db = getDatabase(); } catch (e) { console.error("db unavailable", e.message); }

  // Same export uploaded twice: reuse the saved recap, no second AI call.
  if (db) {
    try {
      const rows = await db.sql`SELECT id, ai FROM recaps WHERE stats_hash = ${hash} LIMIT 1`;
      if (rows.length) {
        const ai = typeof rows[0].ai === "string" ? JSON.parse(rows[0].ai) : rows[0].ai;
        return json({ id: rows[0].id, ai, cached: true });
      }
    } catch (e) { console.error("lookup failed", e.message); }
  }

  // Daily caps keep the free AI credits safe: 5 new recaps per visitor, 20 across the site
  if (db && !stats.sample) {
    try {
      if (!(await allowAI(db, context?.ip, "wrap", 5, 20)))
        return json({ error: "GC Wrapped has hit today's limit for new recaps. Try again tomorrow, or open a recap someone already shared." }, 429);
    } catch (e) { console.error("limit check failed", e.message); }
  }

  let ai;
  try {
    ai = await writeRecap(stats, samples);
  } catch (e) {
    console.error("ai failed", e);
    return json({ error: "The AI couldn't write this recap right now. Try again in a minute." }, 502);
  }

  let id = null, owner = null;
  if (db) {
    try {
      id = newId();
      owner = crypto.randomBytes(18).toString("base64url");
      const sc = computeScore(stats);
      const codename = ai.codename || fallbackCodename(hash);
      const rows = await db.sql`INSERT INTO recaps (id, stats_hash, group_name, year, stats, ai, owner_hash, messages, members, busiest_day, per_day, is_sample, score, score_parts, weight_class, codename)
        VALUES (${id}, ${hash}, ${String(stats.group?.name || "Group").slice(0, 120)}, ${stats.year}, ${statsText}::jsonb, ${JSON.stringify(ai)}::jsonb,
                ${sha(owner)}, ${messages}, ${members}, ${busiest}, ${perDay}, ${!!stats.sample},
                ${sc.score}, ${JSON.stringify(sc.parts)}::jsonb, ${sc.cls}, ${codename})
        ON CONFLICT (stats_hash) DO NOTHING RETURNING id`;
      if (!rows.length) {
        // Someone saved the same export a moment ago: hand back theirs, without the owner key
        const ex = await db.sql`SELECT id FROM recaps WHERE stats_hash = ${hash}`;
        id = ex[0]?.id || null; owner = null;
      }
    } catch (e) { console.error("insert failed", e.message); id = null; owner = null; }
  }
  return json({ id, owner, ai, cached: false });
};

export const config = {
  path: "/api/wrap", method: "POST",
  // Burst protection on top of the daily caps
  rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 4 },
};
