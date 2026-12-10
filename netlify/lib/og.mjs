// Share preview images (1200x630 PNG) for recap and battle links.
import { Resvg } from "@resvg/resvg-js";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const FONT_FILES = ["BricolageGrotesque_800ExtraBold.ttf", "Inter_500Medium.ttf", "Inter_600SemiBold.ttf"];
function fontDir() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(here, "../fonts"), path.join(here, "../../fonts"), path.join(here, "fonts"),
    path.join(process.cwd(), "netlify/fonts"), "/var/task/netlify/fonts",
  ];
  return candidates.find(d => existsSync(path.join(d, FONT_FILES[0]))) || candidates[0];
}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
// Fonts here have no emoji, so drop them rather than draw empty boxes
const clean = s => String(s ?? "").replace(/\p{Extended_Pictographic}|‍|️/gu, "").replace(/\s+/g, " ").trim();
const fit = (s, n) => { s = clean(s); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const fmt = n => Number(n || 0).toLocaleString("en-US");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dateLabel = d => { if (!d) return "-"; const [, m, da] = d.split("-").map(Number); return `${MONTHS[m - 1]} ${da}`; };

function wrapLines(text, maxChars, maxLines) {
  const words = clean(text).split(" "); const lines = []; let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > maxChars && line) { lines.push(line); line = w; if (lines.length === maxLines) break; }
    else line = (line + " " + w).trim();
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) lines[maxLines - 1] = fit(lines[maxLines - 1] + "…", maxChars);
  return lines;
}

const FRAME = inner => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="g1" cx="18%" cy="20%" r="60%"><stop offset="0" stop-color="#7cc8ff" stop-opacity=".30"/><stop offset="1" stop-color="#7cc8ff" stop-opacity="0"/></radialGradient>
    <radialGradient id="g2" cx="88%" cy="95%" r="60%"><stop offset="0" stop-color="#ffb547" stop-opacity=".26"/><stop offset="1" stop-color="#ffb547" stop-opacity="0"/></radialGradient>
    <linearGradient id="gt" x1="0" x2="1"><stop offset="0" stop-color="#7cc8ff"/><stop offset="1" stop-color="#ffb547"/></linearGradient>
  </defs>
  <rect width="1200" height="630" fill="#08080b"/><rect width="1200" height="630" fill="url(#g1)"/><rect width="1200" height="630" fill="url(#g2)"/>
  <g transform="translate(64,58)">
    <path d="M0 8a6 6 0 0 1 6-6h14a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6h-9l-6 5v-5a5 5 0 0 1-5-5z" fill="#7cc8ff"/>
    <path d="M10 22h11a6 6 0 0 0 6-6v-1h2a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5v5l-6-5h-8a5 5 0 0 1-5-5z" fill="#ffb547"/>
    <text x="46" y="26" font-family="Inter" font-weight="600" font-size="26" fill="#f3f1ea">GC Wrapped</text>
  </g>
  ${inner}
</svg>`;

export function recapSVG({ name, year, messages, members, busiestDate, busiestCount, headline, sample }) {
  const nameLines = wrapLines(name, 22, 2);
  const nameY = 214;
  const nameSvg = nameLines.map((l, i) => `<text x="64" y="${nameY + i * 74}" font-family="Bricolage Grotesque" font-weight="800" font-size="70" fill="#f3f1ea">${esc(l)}</text>`).join("");
  const after = nameY + (nameLines.length - 1) * 74;
  const head = wrapLines(headline, 46, 2).map((l, i) => `<text x="64" y="${after + 64 + i * 36}" font-family="Inter" font-weight="500" font-size="28" fill="#c9c6be">${esc(l)}</text>`).join("");
  return FRAME(`
    <text x="64" y="${nameY - 70}" font-family="Inter" font-weight="600" font-size="26" fill="#a3a097">${esc(year ? `${year} wrapped` : "Year wrapped")}${sample ? " · sample group" : ""}</text>
    ${nameSvg}
    ${head}
    <text x="64" y="548" font-family="Bricolage Grotesque" font-weight="800" font-size="104" fill="url(#gt)">${esc(fmt(messages))}</text>
    <text x="70" y="590" font-family="Inter" font-weight="600" font-size="26" fill="#f3f1ea">messages from ${esc(fmt(members))} people</text>
    <g transform="translate(820,430)">
      <rect width="316" height="150" rx="24" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".10"/>
      <text x="28" y="48" font-family="Inter" font-weight="600" font-size="22" fill="#ffb547">Busiest day</text>
      <text x="28" y="104" font-family="Bricolage Grotesque" font-weight="800" font-size="52" fill="#f3f1ea">${esc(dateLabel(busiestDate))}</text>
      <text x="28" y="134" font-family="Inter" font-weight="500" font-size="20" fill="#a3a097">${esc(fmt(busiestCount))} messages</text>
    </g>`);
}

export function battleSVG({ a, b, aRounds, bRounds, winner }) {
  const side = (s, x, won) => `
    <g transform="translate(${x},250)">
      <rect width="420" height="250" rx="28" fill="#ffffff" fill-opacity=".05" stroke="${won ? "#ffb547" : "#ffffff"}" stroke-opacity="${won ? ".7" : ".10"}" stroke-width="${won ? 3 : 1}"/>
      ${won ? `<rect x="150" y="-18" width="120" height="36" rx="18" fill="#ffb547"/><text x="210" y="7" text-anchor="middle" font-family="Inter" font-weight="600" font-size="20" fill="#1a1200">Winner</text>` : ""}
      ${wrapLines(s.name, 20, 2).map((l, i) => `<text x="210" y="${78 + i * 44}" text-anchor="middle" font-family="Bricolage Grotesque" font-weight="800" font-size="40" fill="#f3f1ea">${esc(l)}</text>`).join("")}
      <text x="210" y="200" text-anchor="middle" font-family="Bricolage Grotesque" font-weight="800" font-size="56" fill="${won ? "#ffb547" : "#c9c6be"}">${esc(s.score ?? "-")}</text>
      <text x="210" y="232" text-anchor="middle" font-family="Inter" font-weight="500" font-size="20" fill="#a3a097">Group Score · ${esc(s.cls ? s.cls[0].toUpperCase() + s.cls.slice(1) : "")}</text>
    </g>`;
  return FRAME(`
    <text x="64" y="150" font-family="Inter" font-weight="600" font-size="26" fill="#ffb547">Group battle · 7 rounds</text>
    <text x="64" y="210" font-family="Bricolage Grotesque" font-weight="800" font-size="52" fill="#f3f1ea">${esc(winner === "draw" ? "It ended in a draw" : `${fit(winner === "a" ? a.name : b.name, 24)} wins`)}</text>
    ${side(a, 64, winner === "a")}
    <text x="600" y="395" text-anchor="middle" font-family="Bricolage Grotesque" font-weight="800" font-size="84" fill="#f3f1ea">${esc(aRounds)}-${esc(bRounds)}</text>
    <text x="600" y="432" text-anchor="middle" font-family="Inter" font-weight="500" font-size="20" fill="#a3a097">rounds won</text>
    ${side(b, 716, winner === "b")}
    <text x="64" y="574" font-family="Inter" font-weight="500" font-size="22" fill="#6d6a63">No member names. Group totals only.</text>`);
}

export function renderPNG(svg) {
  const dir = fontDir();
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 1200 },
    font: { fontFiles: FONT_FILES.map(f => path.join(dir, f)), loadSystemFonts: false, defaultFontFamily: "Inter" },
  });
  return resvg.render().asPng();
}
