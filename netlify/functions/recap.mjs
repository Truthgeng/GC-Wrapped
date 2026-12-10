import { getDatabase } from "@netlify/database";
import crypto from "node:crypto";
import { ranksFor, displayName } from "../lib/ranks.mjs";

const parse = v => (typeof v === "string" ? JSON.parse(v) : v);
const sha = s => crypto.createHash("sha256").update(s).digest("hex");

export default async (req, context) => {
  const db = getDatabase();
  const id = context.params?.id;

  // Public counter for the home page
  if (!id || id === "count") {
    const rows = await db.sql`SELECT COUNT(*)::int AS groups, COALESCE(SUM(messages), 0)::bigint AS messages FROM recaps WHERE NOT is_sample`;
    return Response.json({ groups: rows[0].groups, messages: Number(rows[0].messages) }, { headers: { "cache-control": "public, max-age=60" } });
  }

  if (!/^[A-Za-z0-9_-]{4,20}$/.test(id)) return Response.json({ error: "Not found" }, { status: 404 });
  const rows = await db.sql`UPDATE recaps SET views = views + 1 WHERE id = ${id}
    RETURNING id, group_name, year, stats, ai, views, listed, created_at, owner_hash, public_id, codename, show_name, score, score_parts, weight_class, wins, losses`;
  if (!rows.length) return Response.json({ error: "This recap doesn't exist." }, { status: 404 });
  const r = rows[0];
  const ai = parse(r.ai) || {};
  delete ai.codename; // only the owner sees the codename, so a recap link never ties it to the real group

  const ownerKey = req.headers.get("x-owner");
  const isOwner = !!(ownerKey && r.owner_hash && r.owner_hash === sha(ownerKey));
  // Board details are public only when the group is listed under its real name, or to the owner
  const showBoard = r.listed && (r.show_name || isOwner);

  return Response.json({
    id: r.id, stats: parse(r.stats), ai, views: r.views, createdAt: r.created_at,
    listed: showBoard ? r.listed : false, isOwner,
    ranks: showBoard ? await ranksFor(db, r.id) : null,
    board: showBoard ? {
      pid: r.public_id, codename: isOwner ? r.codename : null, showName: r.show_name, name: displayName(r),
      score: r.score, parts: parse(r.score_parts), cls: r.weight_class, wins: r.wins, losses: r.losses,
    } : null,
  });
};

export const config = { path: ["/api/recap/:id", "/api/count"], method: "GET" };
