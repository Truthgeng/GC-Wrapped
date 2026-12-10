import { getDatabase } from "@netlify/database";
import crypto from "node:crypto";
import { ranksFor } from "../lib/ranks.mjs";

const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const SORTS = {
  messages: "messages",
  busiest: "busiest_day",
  views: "views",
  perday: "per_day",
};

export default async (req) => {
  const db = getDatabase();

  if (req.method === "GET") {
    const url = new URL(req.url);
    const sortKey = SORTS[url.searchParams.get("sort")] ? url.searchParams.get("sort") : "messages";
    const col = db.sql.identifier(SORTS[sortKey]);
    const rows = await db.sql`
      SELECT id, group_name, year, messages, members, busiest_day, per_day, views, ai->>'headline' AS headline
      FROM recaps WHERE listed AND NOT is_sample
      ORDER BY ${col} DESC, listed_at ASC LIMIT 25`;
    const total = await db.sql`SELECT COUNT(*)::int AS n FROM recaps WHERE listed AND NOT is_sample`;
    return Response.json({ sort: sortKey, total: total[0].n, rows }, { headers: { "cache-control": "public, max-age=30" } });
  }

  if (req.method === "POST") {
    let body;
    try { body = await req.json(); } catch { return Response.json({ error: "Bad JSON." }, { status: 400 }); }
    const { id, owner, listed } = body || {};
    if (typeof id !== "string" || typeof owner !== "string") return Response.json({ error: "Missing recap or owner key." }, { status: 400 });
    const rows = await db.sql`SELECT owner_hash, is_sample FROM recaps WHERE id = ${id}`;
    if (!rows.length) return Response.json({ error: "Recap not found." }, { status: 404 });
    if (rows[0].is_sample) return Response.json({ error: "The sample group can't join the leaderboard." }, { status: 400 });
    if (!rows[0].owner_hash || rows[0].owner_hash !== sha(owner))
      return Response.json({ error: "Only the person who made this recap can list it." }, { status: 403 });
    await db.sql`UPDATE recaps SET listed = ${!!listed}, listed_at = ${listed ? new Date().toISOString() : null} WHERE id = ${id}`;
    return Response.json({ listed: !!listed, ranks: listed ? await ranksFor(db, id) : null });
  }

  return Response.json({ error: "Method not allowed." }, { status: 405 });
};

export const config = { path: "/api/leaderboard", method: ["GET", "POST"] };
