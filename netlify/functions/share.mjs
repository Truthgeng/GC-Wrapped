import { getDatabase } from "@netlify/database";
import { displayName } from "../lib/ranks.mjs";

// Serves the app page for /r/<id> and /vs/<id> with link preview tags,
// so pasting a link in Telegram or X shows a proper card.
const parse = v => (typeof v === "string" ? JSON.parse(v) : v);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = n => Number(n || 0).toLocaleString("en-US");

async function meta(db, kind, id, origin) {
  if (!/^[A-Za-z0-9_-]{4,20}$/.test(id)) return null;
  if (kind === "r") {
    const r = (await db.sql`SELECT group_name, year, stats, ai FROM recaps WHERE id = ${id}`)[0];
    if (!r) return null;
    const s = parse(r.stats), ai = parse(r.ai) || {};
    return {
      title: `${r.group_name} · ${r.year || ""} wrapped`.replace(/ · $/, ""),
      description: `${fmt(s.totals?.messages)} messages from ${fmt(s.totals?.members)} people. ${ai.headline || ""}`.trim(),
      image: `${origin}/og/r/${id}.png`,
    };
  }
  if (kind === "vs") {
    const b = (await db.sql`SELECT a_id, b_id, winner_id, a_rounds, b_rounds FROM battles WHERE id = ${id}`)[0];
    if (!b) return null;
    const sides = await db.sql`SELECT id, group_name, codename, show_name FROM recaps WHERE id IN (${b.a_id}, ${b.b_id})`;
    const A = displayName(sides.find(x => x.id === b.a_id)), B = displayName(sides.find(x => x.id === b.b_id));
    const winner = b.winner_id === b.a_id ? A : b.winner_id === b.b_id ? B : null;
    return {
      title: `${A} vs ${B}`,
      description: winner ? `${winner} won ${Math.max(b.a_rounds, b.b_rounds)} rounds to ${Math.min(b.a_rounds, b.b_rounds)} on GC Wrapped.` : `It ended in a draw on GC Wrapped.`,
      image: `${origin}/og/vs/${id}.png`,
    };
  }
  return null;
}

export default async (req, context) => {
  const url = new URL(req.url);
  const page = await fetch(new URL("/index.html", url.origin));
  let html = await page.text();
  try {
    const kind = url.pathname.startsWith("/vs/") ? "vs" : "r";
    const m = await meta(getDatabase(), kind, context.params?.id || "", url.origin);
    if (m) {
      const tags = `
<meta property="og:type" content="website">
<meta property="og:url" content="${esc(url.origin + url.pathname)}">
<meta property="og:image" content="${esc(m.image)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(m.title)}">
<meta name="twitter:description" content="${esc(m.description)}">
<meta name="twitter:image" content="${esc(m.image)}">`;
      html = html
        .replace(/<meta (property="og:(type|image|image:width|image:height)"|name="twitter:[a-z]+")[^>]*>/g, "")
        .replace(/<title>[^<]*<\/title>/, `<title>${esc(m.title)} · GC Wrapped</title>`)
        .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${esc(m.title)}">`)
        .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${esc(m.description)}">`)
        .replace("</head>", `${tags}\n</head>`);
    }
  } catch (e) { console.error("share meta failed", e.message); }
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate" } });
};

export const config = { path: ["/r/:id", "/vs/:id"], method: "GET" };
