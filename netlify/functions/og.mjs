import { getDatabase } from "@netlify/database";
import { recapSVG, battleSVG, renderPNG } from "../lib/og.mjs";
import { displayName } from "../lib/ranks.mjs";

const parse = v => (typeof v === "string" ? JSON.parse(v) : v);
const png = buf => new Response(buf, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400, immutable" } });

export default async (req, context) => {
  const { kind, id } = context.params || {};
  const clean = String(id || "").replace(/\.png$/, "");
  if (!/^[A-Za-z0-9_-]{4,20}$/.test(clean)) return new Response("Not found", { status: 404 });
  const db = getDatabase();
  try {
    if (kind === "r") {
      const r = (await db.sql`SELECT group_name, year, stats, ai FROM recaps WHERE id = ${clean}`)[0];
      if (!r) return new Response("Not found", { status: 404 });
      const s = parse(r.stats), ai = parse(r.ai) || {};
      return png(renderPNG(recapSVG({
        name: r.group_name, year: r.year, messages: s.totals?.messages, members: s.totals?.members,
        busiestDate: s.busiestDay?.date, busiestCount: s.busiestDay?.count, headline: ai.headline, sample: !!s.sample,
      })));
    }
    if (kind === "vs") {
      const b = (await db.sql`SELECT a_id, b_id, winner_id, a_rounds, b_rounds FROM battles WHERE id = ${clean}`)[0];
      if (!b) return new Response("Not found", { status: 404 });
      const sides = await db.sql`SELECT id, group_name, codename, show_name, score, weight_class FROM recaps WHERE id IN (${b.a_id}, ${b.b_id})`;
      const A = sides.find(x => x.id === b.a_id), B = sides.find(x => x.id === b.b_id);
      const s = x => ({ name: displayName(x), score: x.score, cls: x.weight_class });
      return png(renderPNG(battleSVG({
        a: s(A), b: s(B), aRounds: b.a_rounds, bRounds: b.b_rounds,
        winner: b.winner_id === b.a_id ? "a" : b.winner_id === b.b_id ? "b" : "draw",
      })));
    }
  } catch (e) { console.error("og failed", e); return new Response("Image failed", { status: 500 }); }
  return new Response("Not found", { status: 404 });
};

export const config = { path: "/og/:kind/:id", method: "GET" };
