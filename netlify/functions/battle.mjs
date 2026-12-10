import { getDatabase } from "@netlify/database";
import { displayName } from "../lib/ranks.mjs";
import { side, parse, ensureCommentary } from "../lib/battles.mjs";

const json = (b, status = 200) => Response.json(b, { status, headers: { "cache-control": "no-store" } });

export default async (req, context) => {
  const db = getDatabase();
  if (req.method !== "GET") return json({ error: "Method not allowed." }, 405);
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
    const commentary = await ensureCommentary(db, b, (await db.sql`SELECT * FROM recaps WHERE id = ${b.a_id}`)[0], (await db.sql`SELECT * FROM recaps WHERE id = ${b.b_id}`)[0]);
    return json({
      id: b.id, a: side(A), b: side(B), winner: b.winner_id === b.a_id ? "a" : b.winner_id === b.b_id ? "b" : "draw",
      aRounds: b.a_rounds, bRounds: b.b_rounds, rounds: parse(b.rounds), commentary, views: b.views, createdAt: b.created_at,
    });
};

export const config = { path: "/api/battle/:id", method: "GET" };
