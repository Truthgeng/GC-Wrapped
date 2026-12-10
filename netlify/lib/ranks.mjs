export async function ranksFor(db, id) {
  const rows = await db.sql`
    SELECT
      (SELECT COUNT(*) FROM recaps o WHERE o.listed AND o.messages > r.messages)::int + 1 AS messages,
      (SELECT COUNT(*) FROM recaps o WHERE o.listed AND o.busiest_day > r.busiest_day)::int + 1 AS busiest,
      (SELECT COUNT(*) FROM recaps o WHERE o.listed AND o.views > r.views)::int + 1 AS views,
      (SELECT COUNT(*) FROM recaps WHERE listed)::int AS total
    FROM recaps r WHERE r.id = ${id} AND r.listed`;
  return rows[0] || null;
}
