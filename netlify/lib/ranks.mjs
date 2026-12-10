export async function ranksFor(db, id) {
  const rows = await db.sql`
    SELECT
      (SELECT COUNT(*) FROM recaps o WHERE o.listed AND o.messages > r.messages)::int + 1 AS messages,
      (SELECT COUNT(*) FROM recaps o WHERE o.listed AND o.busiest_day > r.busiest_day)::int + 1 AS busiest,
      (SELECT COUNT(*) FROM recaps o WHERE o.listed AND o.views > r.views)::int + 1 AS views,
      (SELECT COUNT(*) FROM recaps o WHERE o.listed AND o.weight_class = r.weight_class AND COALESCE(o.score, 0) > COALESCE(r.score, 0))::int + 1 AS score,
      (SELECT COUNT(*) FROM recaps o WHERE o.listed AND o.weight_class = r.weight_class)::int AS class_total,
      (SELECT COUNT(*) FROM recaps WHERE listed)::int AS total
    FROM recaps r WHERE r.id = ${id} AND r.listed`;
  return rows[0] || null;
}

export const displayName = r => (r.show_name ? r.group_name : r.codename) || "A group";
