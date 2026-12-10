import crypto from "node:crypto";

// Per visitor and site-wide daily caps on AI calls. Returns true when the call may go ahead.
export async function allowAI(db, ip, kind, perVisitor, perDay) {
  const day = new Date().toISOString().slice(0, 10);
  const who = crypto.createHash("sha256").update(`gcw:${ip || "unknown"}`).digest("hex").slice(0, 24);
  const [mine, total] = await Promise.all([
    db.sql`SELECT count FROM ai_usage WHERE day = ${day} AND who = ${who} AND kind = ${kind}`,
    db.sql`SELECT COALESCE(SUM(count), 0)::int AS n FROM ai_usage WHERE day = ${day} AND kind = ${kind}`,
  ]);
  if ((mine[0]?.count || 0) >= perVisitor || total[0].n >= perDay) return false;
  await db.sql`INSERT INTO ai_usage (day, who, kind, count) VALUES (${day}, ${who}, ${kind}, 1)
    ON CONFLICT (day, who, kind) DO UPDATE SET count = ai_usage.count + 1`;
  return true;
}
