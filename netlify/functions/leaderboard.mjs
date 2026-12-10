import { getDatabase } from "@netlify/database";
import crypto from "node:crypto";
import { ranksFor, displayName } from "../lib/ranks.mjs";
import { computeScore, fallbackCodename } from "../lib/score.mjs";
import { runLadder } from "../lib/battles.mjs";

const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const SORTS = { score: "score", wins: "wins", messages: "messages", busiest: "busiest_day", views: "views" };
const CLASSES = ["small", "mid", "large"];
const parse = v => (typeof v === "string" ? JSON.parse(v) : v);

export default async (req) => {
  const db = getDatabase();

  if (req.method === "GET") {
    const url = new URL(req.url);
    const sortKey = SORTS[url.searchParams.get("sort")] ? url.searchParams.get("sort") : "score";
    const cls = CLASSES.includes(url.searchParams.get("class")) ? url.searchParams.get("class") : null;
    const col = db.sql.identifier(SORTS[sortKey]);
    // records: more wins first, then fewer losses, then the higher score
    const order = sortKey === "wins" ? db.sql.raw("wins DESC, losses ASC, score DESC NULLS LAST") : null;
    const rows = cls
      ? await db.sql`SELECT id, public_id, group_name, codename, show_name, year, messages, members, busiest_day, views, score, weight_class, wins, losses
          FROM recaps WHERE listed AND NOT is_sample AND weight_class = ${cls} ORDER BY ${order || col} ${order ? db.sql.raw("") : db.sql.raw("DESC NULLS LAST")}, listed_at ASC LIMIT 50`
      : await db.sql`SELECT id, public_id, group_name, codename, show_name, year, messages, members, busiest_day, views, score, weight_class, wins, losses
          FROM recaps WHERE listed AND NOT is_sample ORDER BY ${order || col} ${order ? db.sql.raw("") : db.sql.raw("DESC NULLS LAST")}, listed_at ASC LIMIT 50`;
    const total = await db.sql`SELECT COUNT(*)::int AS n FROM recaps WHERE listed AND NOT is_sample`;
    return Response.json({
      sort: sortKey, class: cls || "all", total: total[0].n,
      rows: rows.map(r => ({
        pid: r.public_id, name: displayName(r), codename: !r.show_name, recapId: r.show_name ? r.id : null,
        year: r.year, messages: r.messages, members: r.members, busiest: r.busiest_day, views: r.views,
        score: r.score, cls: r.weight_class, wins: r.wins, losses: r.losses,
      })),
    }, { headers: { "cache-control": "public, max-age=15" } });
  }

  if (req.method === "POST") {
    let body;
    try { body = await req.json(); } catch { return Response.json({ error: "Bad JSON." }, { status: 400 }); }
    const { id, owner, listed, showName } = body || {};
    if (typeof id !== "string" || typeof owner !== "string") return Response.json({ error: "Missing recap or owner key." }, { status: 400 });
    const rows = await db.sql`SELECT owner_hash, is_sample, stats, ai, codename, public_id, stats_hash, listed AS was_listed FROM recaps WHERE id = ${id}`;
    if (!rows.length) return Response.json({ error: "Recap not found." }, { status: 404 });
    const r = rows[0];
    if (r.is_sample) return Response.json({ error: "The sample group can't join the leaderboard." }, { status: 400 });
    if (!r.owner_hash || r.owner_hash !== sha(owner))
      return Response.json({ error: "Only the person who made this recap can list it." }, { status: 403 });

    if (listed) {
      const stats = parse(r.stats), ai = parse(r.ai) || {};
      const sc = computeScore(stats);
      let codename = r.codename || ai.codename || fallbackCodename(r.stats_hash);
      // codenames must be unique on the board
      for (let n = 2; ; n++) {
        const clash = await db.sql`SELECT 1 FROM recaps WHERE listed AND id <> ${id} AND lower(codename) = lower(${codename}) LIMIT 1`;
        if (!clash.length) break;
        codename = n === 2 ? fallbackCodename(r.stats_hash + id) : `${fallbackCodename(r.stats_hash)} ${n}`;
        if (n > 6) break;
      }
      const pid = r.public_id || crypto.randomBytes(5).toString("base64url");
      await db.sql`UPDATE recaps SET listed = true, listed_at = COALESCE(listed_at, NOW()), show_name = ${!!showName},
        score = ${sc.score}, score_parts = ${JSON.stringify(sc.parts)}::jsonb, weight_class = ${sc.cls},
        codename = ${codename}, public_id = ${pid} WHERE id = ${id}`;
    } else {
      await db.sql`UPDATE recaps SET listed = false WHERE id = ${id}`;
    }
    // A group that has just joined fights its way up its weight class
    let ladder = [];
    if (listed && !r.was_listed) {
      try { ladder = await runLadder(db, id); } catch (e) { console.error("ladder failed", e.message); }
    }
    const out = await db.sql`SELECT public_id, codename, show_name, group_name, score, score_parts, weight_class, wins, losses FROM recaps WHERE id = ${id}`;
    const o = out[0];
    return Response.json({
      listed: !!listed, ladder, ranks: listed ? await ranksFor(db, id) : null,
      board: { pid: o.public_id, codename: o.codename, showName: o.show_name, name: displayName(o), score: o.score, parts: parse(o.score_parts), cls: o.weight_class, wins: o.wins, losses: o.losses },
    });
  }

  return Response.json({ error: "Method not allowed." }, { status: 405 });
};

export const config = { path: "/api/leaderboard", method: ["GET", "POST"] };
