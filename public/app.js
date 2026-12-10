import { analyze, buildSamples } from "/analyze.js";
import { parseHtmlExport, isHtmlPage } from "/parse-html.js";

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = n => Number(n || 0).toLocaleString("en-US");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const hourLabel = h => (h % 12 || 12) + (h < 12 ? "am" : "pm");
const dateLabel = d => { const [y, m, da] = d.split("-").map(Number); return `${MONTHS[m - 1]} ${da}`; };

let state = null; // { id, stats, ai, owner, listed, ranks }

const ownerKey = id => `gcw:owner:${id}`;
const getOwner = id => { try { return localStorage.getItem(ownerKey(id)); } catch { return null; } };
const setOwner = (id, v) => { try { localStorage.setItem(ownerKey(id), v); } catch { } };
const ordinal = n => n + (["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) ? 0 : (n % 10 < 4 ? n % 10 : 0)] || "th");

/* ---------- toast ---------- */
let toastT;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2200);
}

/* ---------- hero animation: messages flow into a core, awards come out ---------- */
function heroAnimation() {
  const cv = $("#heroCanvas"); if (!cv) return;
  const ctx = cv.getContext("2d");
  let W, H, dpr, core;
  const bubbles = [], cards = [];
  const labels = ["Night Shift MVP", "Biggest Wen Asker", "Reply Magnet", "Mod of the Year", "GM Champion", "Chart Watcher", "Docs Defender", "Crowd Favourite"];
  let li = 0, arrivals = 0, pulse = 0, last = performance.now();
  function size() {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    core = { x: W * (W < 760 ? .5 : .58), y: H * .52 };
  }
  function spawn() {
    const left = Math.random() < .62;
    const y = H * (.15 + Math.random() * .7);
    bubbles.push({ x: left ? -60 : W + 60, y, sx: left ? -60 : W + 60, sy: y, t: 0,
      sp: .0035 + Math.random() * .004, w: 36 + Math.random() * 60, c: Math.random() < .55 ? "#7cc8ff" : "#ffb547", lines: 1 + (Math.random() * 2 | 0) });
  }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
  function frame(now) {
    const dt = Math.min(50, now - last) / 16.7; last = now;
    ctx.clearRect(0, 0, W, H);
    if (Math.random() < .09 * dt) spawn();
    // core
    pulse *= Math.pow(.93, dt);
    const R = 34 + pulse * 18;
    const g = ctx.createRadialGradient(core.x, core.y, 0, core.x, core.y, R * 3.2);
    g.addColorStop(0, `rgba(255,181,71,${.35 + pulse * .3})`); g.addColorStop(.4, "rgba(124,200,255,.12)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(core.x, core.y, R * 3.2, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(243,241,234,.5)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(core.x, core.y, R, 0, 7); ctx.stroke();
    ctx.fillStyle = "#f3f1ea"; ctx.beginPath(); ctx.arc(core.x, core.y, 6 + pulse * 4, 0, 7); ctx.fill();
    // bubbles
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i]; b.t += b.sp * dt;
      const e = b.t * b.t * (3 - 2 * b.t);
      const cx = b.sx + (core.x - b.sx) * e, cy = b.sy + (core.y - b.sy) * e + Math.sin(b.t * 6) * 6 * (1 - e);
      const sc = 1 - e * .85;
      ctx.globalAlpha = Math.min(1, b.t * 4) * (1 - e * .6);
      ctx.fillStyle = b.c === "#7cc8ff" ? "rgba(124,200,255,.16)" : "rgba(255,181,71,.16)";
      ctx.strokeStyle = b.c; ctx.lineWidth = 1;
      const w = b.w * sc, h = (14 + b.lines * 8) * sc;
      rr(cx - w / 2, cy - h / 2, w, h, 8 * sc); ctx.fill(); ctx.stroke();
      ctx.fillStyle = b.c;
      for (let l = 0; l < b.lines; l++) ctx.fillRect(cx - w / 2 + 8 * sc, cy - h / 2 + (7 + l * 8) * sc, (w - 16 * sc) * (l ? .6 : 1), 2.5 * sc);
      ctx.globalAlpha = 1;
      if (b.t >= 1) {
        bubbles.splice(i, 1); arrivals++; pulse = Math.min(1, pulse + .25);
        if (arrivals % 9 === 0) cards.push({ t: 0, label: labels[li++ % labels.length], dir: cards.length % 2 ? -1 : 1 });
      }
    }
    // award cards rising out of the core
    for (let i = cards.length - 1; i >= 0; i--) {
      const c = cards[i]; c.t += .006 * dt;
      const e = 1 - Math.pow(1 - Math.min(1, c.t), 3);
      const x = core.x + c.dir * (90 + e * Math.min(220, W * .18)), y = core.y - 20 - e * H * .32;
      ctx.globalAlpha = c.t < .15 ? c.t / .15 : Math.max(0, 1 - (c.t - .7) / .3);
      ctx.font = "600 13px Inter, system-ui";
      const tw = ctx.measureText(c.label).width + 44;
      ctx.fillStyle = "rgba(20,20,26,.9)"; ctx.strokeStyle = "rgba(255,181,71,.6)";
      rr(x - tw / 2, y - 17, tw, 34, 17); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#ffb547"; ctx.beginPath(); ctx.arc(x - tw / 2 + 17, y, 4, 0, 7); ctx.fill();
      ctx.fillStyle = "#f3f1ea"; ctx.fillText(c.label, x - tw / 2 + 29, y + 4.5);
      ctx.globalAlpha = 1;
      if (c.t >= 1) cards.splice(i, 1);
    }
    if (!reduced) requestAnimationFrame(frame);
  }
  size(); addEventListener("resize", size);
  if (reduced) { for (let i = 0; i < 14; i++) { spawn(); bubbles[i].t = Math.random() * .8; } cards.push({ t: .45, label: labels[0], dir: 1 }); frame(performance.now()); }
  else requestAnimationFrame(frame);
}

/* ---------- processing UI ---------- */
const STEPS = ["Reading your export", "Counting every message", "Finding the loudest members", "Writing the awards with AI", "Saving your share link"];
function procOpen(title = "Wrapping your year") {
  $("#procTitle").textContent = title;
  $("#procSteps").innerHTML = STEPS.map(s => `<li><svg viewBox="0 0 24 24" fill="none" stroke-width="2"><circle class="ring" cx="12" cy="12" r="10"/><path class="spin" d="M12 2a10 10 0 0 1 10 10" stroke-linecap="round"/><path class="tick" d="M7 12.5l3.2 3.2L17 9" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${s}</span></li>`).join("");
  $("#procErr").classList.remove("on"); $("#procClose").style.display = "none";
  $("#proc").classList.add("on");
}
function procStep(i, text) {
  const lis = [...document.querySelectorAll("#procSteps li")];
  lis.forEach((li, k) => { li.classList.toggle("done", k < i); li.classList.toggle("on", k === i); });
  if (text && lis[i]) lis[i].querySelector("span").textContent = text;
}
function procFail(msg) {
  $("#procErr").textContent = msg; $("#procErr").classList.add("on"); $("#procClose").style.display = "inline-flex";
  document.querySelectorAll("#procSteps li.on").forEach(li => li.classList.remove("on"));
}
$("#procClose").onclick = () => $("#proc").classList.remove("on");
const tick = () => new Promise(r => setTimeout(r, reduced ? 0 : 380));

async function run(getRaw, { sample = false } = {}) {
  procOpen(sample ? "Wrapping the sample group" : "Wrapping your year");
  try {
    procStep(0);
    const raw = await getRaw();
    await tick();
    procStep(1);
    await tick();
    const analysis = analyze(raw);
    if (sample) analysis.stats.sample = true;
    procStep(1, `Counted ${fmt(analysis.stats.totals.messages)} messages`);
    await tick();
    procStep(2, `Ranked ${fmt(analysis.stats.totals.members)} members`);
    const samples = buildSamples(analysis);
    await tick();
    procStep(3);
    const res = await fetch("/api/wrap", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ stats: analysis.stats, samples }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "The AI step failed. Try again in a minute.");
    procStep(4, data.id ? "Share link ready" : "Recap ready (share link unavailable)");
    await tick();
    procStep(5);
    if (data.id && data.owner) setOwner(data.id, data.owner);
    state = { id: data.id, stats: analysis.stats, ai: data.ai, owner: data.id ? getOwner(data.id) : null, listed: false, ranks: null, board: null };
    if (data.cached && data.id) {
      // Same export as before: pick up its leaderboard status
      fetch(`/api/recap/${data.id}`, { headers: ownerHeaders(data.id) }).then(r => r.ok ? r.json() : null).then(d => { if (d && state && state.id === d.id) { state.listed = d.listed; state.ranks = d.ranks; state.board = d.board; if ($("#recap").classList.contains("on")) showRecap(); } }).catch(() => { });
    }
    if (data.id) history.pushState({}, "", `/r/${data.id}`);
    await tick();
    $("#proc").classList.remove("on");
    showRecap();
    openStory();
  } catch (e) {
    console.error(e);
    procFail(e.message || "Something went wrong reading that file.");
  }
}

const MAX_BYTES = 400 * 1024 * 1024;
const isJson = f => /\.json$/i.test(f.name) || f.type === "application/json";

// Takes whatever the user picked or dropped: result.json, one or more messages.html pages, or a whole export folder.
function readFiles(files) {
  files = [...(files || [])].filter(f => f && !/^\./.test(f.name));
  if (!files.length) return;
  const json = files.find(f => /^result\.json$/i.test(f.name)) || files.find(isJson);
  const pages = files.filter(f => isHtmlPage(f.name));
  if (json) {
    if (json.size > MAX_BYTES) { toast("That file is over 400 MB. Export text only, without media."); return; }
    return run(async () => {
      const text = await json.text();
      try { return JSON.parse(text); } catch { throw new Error("That file isn't valid JSON. Try the export again, or upload the messages.html files instead."); }
    });
  }
  if (pages.length) {
    if (pages.reduce((s, f) => s + f.size, 0) > MAX_BYTES) { toast("Those files are over 400 MB. Export text only, without media."); return; }
    return run(async () => parseHtmlExport(await Promise.all(pages.map(async f => ({ name: f.name, html: await f.text() })))));
  }
  toast(files.some(f => /\.html?$/i.test(f.name)) ? "Pick the messages.html files from your export folder." : "Upload result.json or the messages.html files from your Telegram export.");
}

// A dropped folder arrives as a directory entry. Walk it and collect the files we can use.
async function filesFromDrop(dt) {
  const entries = [...(dt.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!entries.some(e => e.isDirectory)) return [...dt.files];
  const out = [];
  const walk = async (entry, depth) => {
    if (entry.isFile) {
      if (/^result\.json$/i.test(entry.name) || isHtmlPage(entry.name) || (depth === 0 && /\.json$/i.test(entry.name)))
        out.push(await new Promise((res, rej) => entry.file(res, rej)));
      return;
    }
    if (!entry.isDirectory || depth > 2 || /^(photos|files|video_files|voice_messages|round_video_messages|stickers|css|js|images)$/i.test(entry.name)) return;
    const reader = entry.createReader();
    let batch;
    do {
      batch = await new Promise((res, rej) => reader.readEntries(res, rej));
      for (const e of batch) await walk(e, depth + 1);
    } while (batch.length);
  };
  for (const e of entries) await walk(e, 0);
  return out;
}

/* ---------- story ---------- */
let slideIdx = 0, slideEls = [], timer = null, progressStart = 0, paused = false, pauseAt = 0;
const SLIDE_MS = 6500;

function slidesFor({ stats: s, ai }) {
  const yr = s.year || "This year";
  const top = s.topMembers;
  const glow = (a, b) => `<div class="bgA" style="background:radial-gradient(50% 40% at 30% 20%,${a},transparent 70%),radial-gradient(50% 40% at 80% 90%,${b},transparent 70%)"></div>`;
  const maxM = Math.max(...s.months, 1);
  const awards = ai.awards || [];
  const out = [];

  out.push(`${glow("rgba(124,200,255,.5)", "rgba(255,181,71,.4)")}
    <div class="kick enter">${esc(s.group.name)}</div>
    <h2 class="enter">${yr}, wrapped.</h2>
    <p class="s enter">${esc(ai.headline)}</p>
    <div class="yr enter">${s.year || "Wrapped"}</div>
    <div class="enter" style="color:var(--mute);font-size:13px;margin-top:14px">Tap to continue</div>`);

  out.push(`${glow("rgba(255,181,71,.45)", "rgba(255,107,90,.3)")}
    <div class="kick enter">This group sent</div>
    <div class="huge g enter">${fmt(s.totals.messages)}</div>
    <h2 class="enter">messages.</h2>
    <p class="s enter">That's ${fmt(s.perDay)} a day across ${fmt(s.totals.activeDays)} active days, from ${fmt(s.totals.members)} people.</p>`);

  if (s.busiestDay) out.push(`${glow("rgba(255,107,90,.45)", "rgba(255,181,71,.3)")}
    <div class="kick enter">The day it all happened</div>
    <h2 class="enter">${dateLabel(s.busiestDay.date)}</h2>
    <div class="huge enter">${fmt(s.busiestDay.count)}</div>
    <p class="s enter">messages in one day. ${esc(ai.busiestDayReason)}</p>`);

  out.push(`${glow("rgba(124,200,255,.4)", "rgba(95,227,176,.25)")}
    <div class="kick enter">The year in chapters</div>
    <div class="chapters">${(ai.chapters || []).map(c => `<div class="enter"><span>${esc(c.months)}</span><b>${esc(c.title)}</b><span>${esc(c.line)}</span></div>`).join("")}</div>
    <div class="mini-bars">${s.months.map((v, i) => `<div><i style="height:${Math.max(3, v / maxM * 100)}%;animation-delay:${i * 40}ms"></i><span>${MONTHS[i][0]}</span></div>`).join("")}</div>`);

  out.push(`${glow("rgba(255,181,71,.45)", "rgba(124,200,255,.3)")}
    <div class="kick enter">The loudest voices</div>
    <h2 class="enter">${esc(top[0].name)} carried the chat.</h2>
    <p class="s enter">${top[0].share}% of every message in the group came from one person.</p>
    <div class="podium">${top.slice(0, 5).map((m, i) => `<div class="row enter"><span class="rk">${i + 1}</span><span class="nm">${esc(m.name)}</span><span class="ct">${fmt(m.count)}</span></div>`).join("")}</div>`);

  out.push(`${glow("rgba(124,200,255,.45)", "rgba(255,107,90,.25)")}
    <div class="kick enter">When the group comes alive</div>
    <h2 class="enter">${DAYS[s.peak.weekday]} at ${hourLabel(s.peak.hour)}.</h2>
    <p class="s enter">The busiest hour of the week. ${s.superlatives.nightOwl ? `Meanwhile ${esc(s.superlatives.nightOwl.name)} sent ${s.superlatives.nightOwl.value}% of their messages after midnight.` : ""}</p>
    <div class="foot enter" style="margin-top:auto">${heatHTML(s.heat, true)}</div>`);

  for (let i = 0; i < awards.length; i += 2) {
    out.push(`${glow("rgba(255,181,71,.5)", "rgba(255,107,90,.3)")}
      <div class="kick enter">Awards ${i / 2 + 1} of ${Math.ceil(awards.length / 2)}</div>
      <h2 class="enter">${["And the award goes to...", "The winners keep coming.", "Saving the best for last."][Math.min(2, i / 2)]}</h2>
      <div style="margin-top:auto">${awards.slice(i, i + 2).map(a => `<div class="award enter"><div class="t">${esc(a.title)}</div><div class="w">${esc(a.winner)}</div><div class="r">${esc(a.reason)}</div></div>`).join("")}</div>`);
  }

  if ((ai.topQuestions || []).length) out.push(`${glow("rgba(124,200,255,.45)", "rgba(255,181,71,.25)")}
    <div class="kick enter">${fmt(s.totals.questions)} questions asked. The ones that kept coming back:</div>
    <div class="qlist">${ai.topQuestions.map(q => `<div class="enter">${esc(q)}</div>`).join("")}</div>
    <div class="foot enter">${s.totals.wen ? `"wen" was typed ${fmt(s.totals.wen)} times.` : ""}</div>`);

  out.push(`${glow("rgba(95,227,176,.35)", "rgba(124,200,255,.3)")}
    <div class="kick enter">What you talked about</div>
    <h2 class="enter">${esc((s.topWords[0] || ["chat"])[0])}, ${esc((s.topWords[1] || ["more chat"])[0])} and ${esc((s.topWords[2] || ["memes"])[0])}.</h2>
    <div class="chips enter">${s.topWords.slice(0, 12).map(([w, c]) => `<span>${esc(w)}<em>${fmt(c)}</em></span>`).join("")}</div>
    <div class="chips enter">${s.topEmoji.slice(0, 6).map(([e, c]) => `<span>${esc(e)}<em>${fmt(c)}</em></span>`).join("")}</div>
    ${(ai.insideJokes || []).length ? `<p class="s enter" style="margin-top:auto">Inside jokes: ${ai.insideJokes.map(esc).join(" · ")}</p>` : ""}`);

  out.push(`${glow("rgba(255,181,71,.45)", "rgba(124,200,255,.4)")}
    <div class="kick enter">The verdict</div>
    <h2 class="enter">${esc(ai.personality)}</h2>
    <p class="s enter" style="margin-top:auto">Next year: ${esc(ai.prediction)}</p>`);

  out.push(`${glow("rgba(124,200,255,.5)", "rgba(255,181,71,.45)")}
    <div class="kick enter">${esc(s.group.name)}</div>
    <h2 class="enter">That was ${yr}.</h2>
    <p class="s enter">Send it to the group so everyone can see their awards.</p>
    <div class="end-actions">
      <button class="btn primary" data-act="share">${state && state.id ? "Copy share link" : "Share"}</button>
      ${canList() && !state.listed ? `<button class="btn ghost" data-act="join">Join the leaderboard</button>` : ""}
      <button class="btn ghost" data-act="card">Download card</button>
      <button class="btn ghost" data-act="full">See full recap</button>
    </div>`);
  return out;
}

function openStory() {
  if (!state) return;
  const html = slidesFor(state);
  $("#slides").innerHTML = html.map(h => `<section class="slide">${h}</section>`).join("");
  $("#bars").innerHTML = html.map(() => "<i><b></b></i>").join("");
  slideEls = [...document.querySelectorAll("#slides .slide")];
  $("#story").classList.add("on"); document.body.style.overflow = "hidden";
  go(0);
}
function closeStory() { $("#story").classList.remove("on"); document.body.style.overflow = ""; cancelAnimationFrame(timer); }
function go(i) {
  if (i < 0) i = 0;
  if (i >= slideEls.length) { closeStory(); return; }
  slideIdx = i; paused = false;
  slideEls.forEach((el, k) => el.classList.toggle("on", k === i));
  // restart entry animations
  const el = slideEls[i]; el.classList.remove("on"); void el.offsetWidth; el.classList.add("on");
  document.querySelectorAll("#bars b").forEach((b, k) => b.style.width = k < i ? "100%" : "0");
  progressStart = performance.now();
  cancelAnimationFrame(timer);
  const isLast = i === slideEls.length - 1;
  $("#stage").classList.toggle("last", isLast);
  const step = now => {
    if (!paused) {
      const p = Math.min(1, (now - progressStart) / SLIDE_MS);
      const bar = document.querySelectorAll("#bars b")[i]; if (bar) bar.style.width = (isLast ? 100 : p * 100) + "%";
      if (p >= 1 && !isLast) return go(i + 1);
    }
    timer = requestAnimationFrame(step);
  };
  timer = requestAnimationFrame(step);
}
$("#tapR").onclick = () => go(slideIdx + 1);
$("#tapL").onclick = () => go(slideIdx - 1);
$("#storyX").onclick = closeStory;
const stage = $("#stage");
stage.addEventListener("pointerdown", e => { if (e.target.closest("button")) return; paused = true; pauseAt = performance.now(); });
stage.addEventListener("pointerup", () => { if (paused) { progressStart += performance.now() - pauseAt; paused = false; } });
addEventListener("keydown", e => {
  if (!$("#story").classList.contains("on")) return;
  if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); go(slideIdx + 1); }
  if (e.key === "ArrowLeft") go(slideIdx - 1);
  if (e.key === "Escape") closeStory();
});
$("#slides").addEventListener("click", e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  e.stopPropagation(); act(b.dataset.act);
});

/* ---------- actions ---------- */
async function act(a) {
  if (a === "share") {
    const url = state.id ? `${location.origin}/r/${state.id}` : location.origin;
    if (navigator.share && matchMedia("(pointer:coarse)").matches) {
      try { await navigator.share({ title: `${state.stats.group.name} · ${state.stats.year || ""} wrapped`, url }); return; } catch { }
    }
    try { await navigator.clipboard.writeText(url); toast("Link copied"); } catch { prompt("Copy this link", url); }
  }
  if (a === "listcode") return setListed(true, false);
  if (a === "listname" || a === "usename") return setListed(true, true);
  if (a === "usecode") return setListed(true, false);
  if (a === "unlist") return setListed(false);
  if (a === "join") { closeStory(); const c = document.querySelector(".lbcard"); if (c) c.scrollIntoView({ block: "center" }); return; }
  if (a === "card") downloadCard();
  if (a === "full") { closeStory(); scrollTo({ top: 0 }); }
  if (a === "story") openStory();
}

/* ---------- heatmap ---------- */
function heatHTML(heat, compact = false) {
  const max = Math.max(1, ...heat.flat());
  const order = [1, 2, 3, 4, 5, 6, 0];
  const short = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const col = v => { const t = Math.pow(v / max, .7); return `rgba(${Math.round(124 + (255 - 124) * t)},${Math.round(200 + (181 - 200) * t)},${Math.round(255 + (71 - 255) * t)},${.06 + t * .94})`; };
  let h = `<div class="heat" ${compact ? 'style="gap:2px"' : ""}>`;
  for (const d of order) {
    h += `<span>${short[d][0]}${compact ? "" : short[d].slice(1, 2)}</span>` + heat[d].map((v, hr) => `<i title="${short[d]} ${hourLabel(hr)}: ${v}" style="background:${col(v)}"></i>`).join("");
  }
  return h + "</div>";
}

/* ---------- full recap page ---------- */
function monthsSVG(months, chapters) {
  const max = Math.max(1, ...months), W = 600, H = 150, bw = W / 12;
  return `<svg viewBox="0 0 ${W} ${H + 22}" role="img" aria-label="Messages per month">
    <defs><linearGradient id="mg" x1="0" x2="0" y1="1" y2="0"><stop offset="0" stop-color="#7cc8ff"/><stop offset="1" stop-color="#ffb547"/></linearGradient></defs>
    ${months.map((v, i) => { const h = Math.max(2, v / max * H); return `<rect x="${i * bw + 6}" y="${H - h}" width="${bw - 12}" height="${h}" rx="5" fill="url(#mg)"><title>${MONTHS[i]}: ${fmt(v)}</title></rect><text x="${i * bw + bw / 2}" y="${H + 16}" text-anchor="middle" fill="#8a877f" font-size="15" font-family="Inter">${MONTHS[i]}</text>`; }).join("")}
  </svg>`;
}

function showRecap() {
  const { stats: s, ai, id } = state;
  const top = s.topMembers, max = top[0]?.count || 1;
  const sup = s.superlatives || {};
  const supList = [
    ["Night owl", sup.nightOwl], ["Reply magnet", sup.replyMagnet], ["Crowd favourite", sup.crowdFavourite],
    ["Question master", sup.questionMaster], ["GM champion", sup.gmChampion], ["Most loyal", sup.mostLoyal],
  ].filter(x => x[1]);
  const visitor = !!state.visitor;
  $("#landing").style.display = "none";
  const r = $("#recap");
  r.innerHTML = `
    <div class="rhead">
      <div>
        <h1>${esc(s.group.name)}<br><span style="color:var(--mute)">${s.year || ""} wrapped</span></h1>
        <div class="meta">${dateLabel(s.range.from)} to ${dateLabel(s.range.to)} · ${fmt(s.totals.members)} members${state.views ? ` · viewed ${fmt(state.views)} ${state.views === 1 ? "time" : "times"}` : ""}</div>
        ${s.sample ? `<span class="sample-tag">Sample group. All names and messages are made up.</span>` : ""}
      </div>
      <div class="acts">
        <button class="btn primary" data-act="story">Play story</button>
        <button class="btn ghost" data-act="share">Copy link</button>
        <button class="btn ghost" data-act="card">Download card</button>
      </div>
    </div>
    <p class="verdict">${esc(ai.headline)}</p>
    <div class="bento">
      ${lbCardHTML()}
      <div class="card c4"><h3>Messages</h3><div class="stat g">${fmt(s.totals.messages)}</div><p class="note">${fmt(s.perDay)} a day · ${fmt(s.totals.activeDays)} active days · longest run ${fmt(s.streak.days)} days straight</p></div>
      <div class="card c4"><h3>Busiest day</h3><div class="stat">${s.busiestDay ? dateLabel(s.busiestDay.date) : "-"}</div><p class="note">${s.busiestDay ? fmt(s.busiestDay.count) + " messages. " : ""}${esc(ai.busiestDayReason)}</p></div>
      <div class="card c4"><h3>Peak hour</h3><div class="stat">${hourLabel(s.peak.hour)}</div><p class="note">${DAYS[s.peak.weekday]} are the loudest. ${fmt(s.totals.questions)} questions, ${fmt(s.totals.reactions)} reactions, ${fmt(s.totals.gm)} gms.</p></div>

      <div class="card c7 months"><h3>Messages per month</h3>${monthsSVG(s.months)}</div>
      <div class="card c5"><h3>The year in chapters</h3><div class="chapters">${(ai.chapters || []).map(c => `<div><span>${esc(c.months)}</span><b>${esc(c.title)}</b><span>${esc(c.line)}</span></div>`).join("")}</div></div>

      <div class="card c5 tall"><h3>Top members</h3>${top.map((m, i) => `<div class="mrow"><span class="rk">${i + 1}</span><span class="nm">${esc(m.name)}</span><span class="ct">${fmt(m.count)}</span><div class="bar"><i style="width:${m.count / max * 100}%"></i></div></div>`).join("")}</div>
      <div class="card c7"><h3>Awards</h3><div class="awards-grid">${(ai.awards || []).map(a => `<div class="award"><div class="t">${esc(a.title)}</div><div class="w">${esc(a.winner)}</div><div class="r">${esc(a.reason)}</div></div>`).join("")}</div></div>

      <div class="card c7"><h3>When the group talks (local time of the export)</h3>${heatHTML(s.heat)}</div>
      <div class="card c4 nums"><h3>By the numbers</h3><div class="sup">${supList.map(([t, v]) => `<div><small>${t}</small><b>${esc(v.name)}</b><span>${fmt(v.value)}${v.unit.startsWith("%") ? "" : " "}${esc(v.unit)}</span></div>`).join("")}</div></div>

      <div class="card c4"><h3>Questions that kept coming back</h3><div class="qlist" style="margin-top:0">${(ai.topQuestions || []).map(q => `<div>${esc(q)}</div>`).join("")}</div></div>
      <div class="card c4"><h3>Most used words and emoji</h3>
        <div class="chips" style="margin-top:0">${s.topWords.map(([w, c]) => `<span>${esc(w)}<em>${fmt(c)}</em></span>`).join("")}</div>
        <div class="chips">${s.topEmoji.map(([e, c]) => `<span>${esc(e)}<em>${fmt(c)}</em></span>`).join("")}</div>
        ${s.mostReacted ? `<p class="note" style="margin-top:16px">Most reacted message: "${esc(s.mostReacted.text)}" by ${esc(s.mostReacted.from)}, ${fmt(s.mostReacted.count)} reactions on ${dateLabel(s.mostReacted.date)}.</p>` : ""}
      </div>

      <div class="card c12"><h3>The verdict</h3><p style="font:600 22px/1.35 var(--display)">${esc(ai.personality)}</p>
        ${(ai.insideJokes || []).length ? `<div class="chips">${ai.insideJokes.map(j => `<span>${esc(j)}</span>`).join("")}</div>` : ""}
        <p class="note" style="margin-top:14px">Next year: ${esc(ai.prediction)}</p></div>
    </div>
    <div class="made">${visitor ? `<p class="note" style="margin-bottom:14px">Want this for your own group?</p><a class="btn primary" href="/">Wrap your group</a>` : `<a class="btn ghost" href="/">Wrap another group</a>`}</div>`;
  r.classList.add("on");
  r.onclick = e => { const b = e.target.closest("[data-act]"); if (b) act(b.dataset.act); };
  loadMyBattles();
  document.title = `${s.group.name} · ${s.year || ""} wrapped`;
}

/* ---------- share card (1080x1350 PNG) ---------- */
async function downloadCard() {
  const { stats: s, ai } = state;
  try { await Promise.all([document.fonts.load("800 80px 'Bricolage Grotesque'"), document.fonts.load("600 40px Inter, sans-serif"), document.fonts.load("500 30px Inter, sans-serif"), document.fonts.load("700 30px Inter, sans-serif")]); } catch { }
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1350;
  const x = c.getContext("2d");
  x.fillStyle = "#08080b"; x.fillRect(0, 0, 1080, 1350);
  const g1 = x.createRadialGradient(250, 260, 0, 250, 260, 650); g1.addColorStop(0, "rgba(124,200,255,.35)"); g1.addColorStop(1, "rgba(0,0,0,0)");
  const g2 = x.createRadialGradient(880, 1100, 0, 880, 1100, 650); g2.addColorStop(0, "rgba(255,181,71,.3)"); g2.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g1; x.fillRect(0, 0, 1080, 1350); x.fillStyle = g2; x.fillRect(0, 0, 1080, 1350);
  const wrapText = (t, X, Y, maxW, lh, font, color, maxLines = 3) => {
    x.font = font; x.fillStyle = color; const words = String(t).split(" "); let line = "", lines = 0;
    for (const w of words) { const test = line ? line + " " + w : w; if (x.measureText(test).width > maxW && line) { x.fillText(line, X, Y); Y += lh; line = w; if (++lines >= maxLines - 1) { } } else line = test; if (lines >= maxLines) break; }
    if (lines < maxLines) x.fillText(line, X, Y); return Y + lh;
  };
  x.fillStyle = "#a3a097"; x.font = "500 34px Inter, sans-serif"; x.fillText(`${s.year || ""} wrapped`, 80, 130);
  let y = wrapText(s.group.name, 80, 215, 920, 86, "800 82px 'Bricolage Grotesque', Inter, sans-serif", "#f3f1ea", 2);
  const grad = x.createLinearGradient(80, 0, 700, 0); grad.addColorStop(0, "#7cc8ff"); grad.addColorStop(1, "#ffb547");
  x.font = "800 170px 'Bricolage Grotesque', Inter, sans-serif"; x.fillStyle = grad; x.fillText(fmt(s.totals.messages), 74, y + 130);
  x.fillStyle = "#f3f1ea"; x.font = "600 40px Inter, sans-serif"; x.fillText(`messages from ${fmt(s.totals.members)} people`, 80, y + 212);
  y += 280;
  x.fillStyle = "#a3a097"; x.font = "600 30px Inter, sans-serif"; x.fillText("Top members", 80, y);
  s.topMembers.slice(0, 3).forEach((m, i) => {
    x.fillStyle = "#ffb547"; x.font = "800 44px 'Bricolage Grotesque', Inter, sans-serif"; x.fillText(String(i + 1), 80, y + 70 + i * 68);
    x.fillStyle = "#f3f1ea"; x.font = "600 42px Inter, sans-serif"; x.fillText(m.name.slice(0, 26), 140, y + 70 + i * 68);
    x.fillStyle = "#a3a097"; x.font = "500 34px Inter, sans-serif"; x.textAlign = "right"; x.fillText(fmt(m.count), 1000, y + 70 + i * 68); x.textAlign = "left";
  });
  y += 300;
  const a = (ai.awards || [])[0];
  if (a) {
    x.fillStyle = "rgba(255,255,255,.06)"; x.beginPath(); x.roundRect(80, y - 50, 920, 200, 28); x.fill();
    x.fillStyle = "#ffb547"; x.font = "700 30px Inter, sans-serif"; x.fillText(a.title, 116, y + 2);
    wrapText(a.winner, 116, y + 66, 850, 54, "800 50px 'Bricolage Grotesque', Inter, sans-serif", "#f3f1ea", 1);
    wrapText(a.reason, 116, y + 116, 850, 36, "500 28px Inter, sans-serif", "#cfccc4", 1);
  }
  const facts = [s.busiestDay && ["Busiest day", dateLabel(s.busiestDay.date)], ["Peak", `${DAYS[s.peak.weekday].slice(0, 3)} ${hourLabel(s.peak.hour)}`], ["Top word", (s.topWords[0] || ["-"])[0]]].filter(Boolean);
  facts.forEach(([k, v], i) => {
    const X = 80 + i * 320;
    x.fillStyle = "#a3a097"; x.font = "500 26px Inter, sans-serif"; x.fillText(k, X, 1190);
    x.fillStyle = "#f3f1ea"; x.font = "800 40px 'Bricolage Grotesque', Inter, sans-serif"; x.fillText(String(v).slice(0, 14), X, 1236);
  });
  x.fillStyle = "#6d6a63"; x.font = "500 28px Inter, sans-serif"; x.fillText(`${location.host}${state.id ? "/r/" + state.id : ""}`, 80, 1300);
  x.textAlign = "right"; x.fillText("GC Wrapped", 1000, 1300); x.textAlign = "left";
  const link = document.createElement("a");
  link.download = `${s.group.name.replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/\s+/g, "-") || "group"}-wrapped.png`;
  link.href = c.toDataURL("image/png"); link.click();
  toast("Card downloaded");
}

/* ---------- leaderboard ---------- */
const CLASS_NAME = { small: "Small", mid: "Mid", large: "Large" };
const CLASS_RANGE = { small: "under 100 members", mid: "100 to 1,000 members", large: "1,000+ members" };
function canList() { return !!(state && state.id && state.owner && !state.stats.sample); }
const myGroup = () => { try { return JSON.parse(localStorage.getItem("gcw:mygroup") || "null"); } catch { return null; } };
const setMyGroup = v => { try { v ? localStorage.setItem("gcw:mygroup", JSON.stringify(v)) : localStorage.removeItem("gcw:mygroup"); } catch { } };
const ownerHeaders = id => { const o = getOwner(id); return o ? { "x-owner": o } : {}; };

function ranksHTML(r, b) {
  if (!r) return "";
  const cls = b && b.cls ? `<span><b>${ordinal(r.score)}</b> of ${fmt(r.class_total)} in ${CLASS_NAME[b.cls]}</span>` : "";
  return `<div class="ranks">${cls}<span><b>${ordinal(r.messages)}</b> most messages</span><span><b>${ordinal(r.busiest)}</b> biggest day</span><span><b>${ordinal(r.views)}</b> most viewed</span><span>${fmt(r.total)} groups listed</span></div>`;
}

const PART_LABEL = { activity: ["Activity", 30], reactions: ["Hype", 20], consistency: ["Consistency", 20], conversation: ["Conversation", 15], spread: ["Spread", 15] };
function scoreHTML(b) {
  if (!b || b.score == null) return "";
  const parts = b.parts ? Object.entries(PART_LABEL).map(([k, [label, max]]) =>
    `<div class="part"><span>${label}</span><i><b style="width:${Math.round((b.parts[k] || 0) / max * 100)}%"></b></i><em>${b.parts[k] || 0}/${max}</em></div>`).join("") : "";
  return `<div class="scorebox"><div class="ring" style="--p:${b.score}"><b>${b.score}</b><span>Group Score</span></div><div class="parts">${parts}</div></div>`;
}

function lbCardHTML() {
  const s = state, b = s.board;
  if (s.stats.sample) return `<div class="card c12 lbcard"><div><h3>Leaderboard</h3><p class="note">The sample group stays off the leaderboard. Wrap a real group to compete.</p></div><a class="btn ghost sm" href="/#leaderboard">See the leaderboard</a></div>`;
  if (canList()) {
    if (s.listed && b) {
      return `<div class="card c12 lbcard listed">
        <div class="lbmain">
          <h3>On the leaderboard as <span class="dn">${esc(b.name)}</span>${b.showName ? "" : ` <span class="tag">codename</span>`}</h3>
          <p class="note">${CLASS_NAME[b.cls]} weight class (${CLASS_RANGE[b.cls]}) · record ${b.wins}W ${b.losses}L${b.showName ? "" : " · only you can see which group this is"}</p>
          ${ranksHTML(s.ranks, b)}
          <div class="lbacts"><a class="btn primary sm" href="/#leaderboard">View leaderboard</a><button class="btn ghost sm" data-act="${b.showName ? "usecode" : "usename"}">${b.showName ? "Use the codename instead" : "Show the real group name"}</button><button class="btn ghost sm" data-act="unlist">Remove</button></div>
          ${s.ladder && s.ladder.length ? `<p class="ladder-note">${esc(ladderLine(s.ladder))}</p>` : ""}
          <div id="myBattles"></div>
        </div>
        ${scoreHTML(b)}
      </div>`;
    }
    const code = s.ai && s.ai.codename;
    return `<div class="card c12 lbcard">
      <div><h3>Join the leaderboard</h3>
      <p class="note">Your group gets a Group Score out of 100, takes its place in its weight class, and automatically battles its way up against the groups above it. Member names never appear there. Join under an AI codename${code ? ` (<b style="color:var(--ink)">${esc(code)}</b>)` : ""} so nobody knows which group it is, or under the real name.</p></div>
      <div class="lbacts"><button class="btn primary sm" data-act="listcode">Join with codename</button><button class="btn ghost sm" data-act="listname">Join with group name</button></div>
    </div>`;
  }
  if (s.listed && b) return `<div class="card c12 lbcard listed"><div class="lbmain"><h3>On the leaderboard</h3><p class="note">${CLASS_NAME[b.cls]} weight class · record ${b.wins}W ${b.losses}L</p>${ranksHTML(s.ranks, b)}<div class="lbacts"><a class="btn ghost sm" href="/#leaderboard">View leaderboard</a></div></div>${scoreHTML(b)}</div>`;
  return "";
}

async function loadMyBattles() {
  const box = $("#myBattles"); if (!box || !state.board || !state.board.pid) return;
  try {
    const d = await (await fetch(`/api/battle/for?pid=${encodeURIComponent(state.board.pid)}`)).json();
    if (!d.battles || !d.battles.length) { box.innerHTML = `<p class="note" style="margin-top:14px">No battles yet. Challenge a group from the leaderboard.</p>`; return; }
    box.innerHTML = `<div class="mybattles">${d.battles.map(x => `<a href="/vs/${encodeURIComponent(x.id)}" class="res ${x.result}"><b>${x.result === "win" ? "W" : x.result === "loss" ? "L" : "D"}</b> vs ${esc(x.opponent)}</a>`).join("")}</div>`;
  } catch { }
}

function ladderLine(l) {
  const won = l.filter(x => x.result === "win").map(x => x.opponent);
  const stop = l.find(x => x.result !== "win");
  const parts = [];
  if (won.length) parts.push(`Beat ${won.join(", ")}`);
  if (stop) parts.push(stop.result === "draw" ? `drew with ${stop.opponent}` : `lost to ${stop.opponent}`);
  const line = parts.join(", then ");
  return line ? line.charAt(0).toUpperCase() + line.slice(1) + "." : "";
}

async function setListed(listed, showName = false) {
  if (!canList()) return;
  try {
    const res = await fetch("/api/leaderboard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: state.id, owner: state.owner, listed, showName }) });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Couldn't update the leaderboard.");
    state.listed = d.listed; state.ranks = d.ranks; state.board = d.board;
    if (d.ladder && d.ladder.length) state.ladder = d.ladder;
    if (listed && d.board) setMyGroup({ id: state.id, pid: d.board.pid, name: d.board.name });
    else { const mg = myGroup(); if (mg && mg.id === state.id) setMyGroup(null); }
    const fromStory = $("#story").classList.contains("on");
    if (fromStory) closeStory();
    showRecap();
    const c = document.querySelector(".lbcard"); if (c && fromStory) c.scrollIntoView({ block: "center" });
    toast(listed && d.board ? (d.ladder && d.ladder.length ? `Joined. ${ladderLine(d.ladder)}` : `Listed as ${d.board.name}. Group Score ${d.board.score}`) : "Removed from the leaderboard");
  } catch (e) { toast(e.message); }
}

let lbSort = "score", lbClass = "all";
const METRIC = {
  score: r => [r.score ?? "-", "score"],
  wins: r => [`${r.wins}W ${r.losses}L`, "record"],
  messages: r => [fmt(r.messages), "messages"],
  busiest: r => [fmt(r.busiest), "in one day"],
  views: r => [fmt(r.views), "views"],
};
async function loadLeaderboard() {
  const box = $("#lbList"); if (!box) return;
  document.querySelectorAll("#lbTabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.sort === lbSort)));
  document.querySelectorAll("#lbClasses button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.cls === lbClass)));
  const mg = myGroup();
  try {
    const res = await fetch(`/api/leaderboard?sort=${lbSort}${lbClass !== "all" ? `&class=${lbClass}` : ""}`);
    if (!res.ok) throw new Error();
    const d = await res.json();
    if (!d.rows.length) {
      box.innerHTML = `<div class="lb-empty">${lbClass === "all" ? "No groups on the board yet." : `No ${CLASS_NAME[lbClass]} groups yet.`} Wrap yours and take the top spot.<br><label class="btn primary sm" for="file">Wrap my group</label></div>`;
      return;
    }
    box.innerHTML = d.rows.map((r, i) => {
      const [v, unit] = METRIC[lbSort](r);
      const name = r.recapId ? `<a href="/r/${encodeURIComponent(r.recapId)}">${esc(r.name)}</a>` : esc(r.name);
      const isMe = mg && mg.pid === r.pid;
      const btn = isMe ? `<span class="tag">you</span>` : "";
      return `<div class="lbrow new${isMe ? " me" : ""}" style="animation-delay:${i * 30}ms">
        <span class="rk">${i + 1}</span>
        <div style="min-width:0"><div class="gn">${name}${r.codename ? ` <span class="tag">codename</span>` : ""}</div>
          <div class="hl"><span class="cls ${r.cls}">${CLASS_NAME[r.cls] || ""}</span> ${fmt(r.members)} members · ${r.wins}W ${r.losses}L</div></div>
        <div class="val"><b>${v}</b><span>${unit}</span></div>
        <div class="act">${btn}</div></div>`;
    }).join("");
  } catch {
    box.innerHTML = `<div class="lb-empty">The leaderboard couldn't load right now.</div>`;
  }
}
document.querySelectorAll("#lbTabs button").forEach(b => b.addEventListener("click", () => { lbSort = b.dataset.sort; loadLeaderboard(); }));
document.querySelectorAll("#lbClasses button").forEach(b => b.addEventListener("click", () => { lbClass = b.dataset.cls; loadLeaderboard(); }));

/* ---------- battle page ---------- */
async function loadBattle(id) {
  $("#landing").style.display = "none";
  const r = $("#recap"); r.classList.add("on");
  r.innerHTML = `<p class="note" style="padding:60px 0">Loading battle...</p>`;
  try {
    const res = await fetch(`/api/battle/${encodeURIComponent(id)}`);
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Not found");
    const c = d.commentary || {};
    const sideHTML = (s, key) => `<div class="fighter ${d.winner === key ? "won" : d.winner === "draw" ? "" : "lost"}">
        ${d.winner === key ? `<span class="crown">Winner</span>` : ""}
        <div class="fname">${s.recapId ? `<a href="/r/${encodeURIComponent(s.recapId)}">${esc(s.name)}</a>` : esc(s.name)}</div>
        <div class="fmeta"><span class="cls ${s.cls}">${CLASS_NAME[s.cls] || ""}</span>${s.codename ? ` <span class="tag">codename</span>` : ""}</div>
        <div class="fscore"><b>${s.score ?? "-"}</b><span>Group Score</span></div>
        <div class="fmeta">${fmt(s.members)} members · ${s.wins}W ${s.losses}L</div></div>`;
    r.innerHTML = `
      <div class="battle">
        <p class="kick">Group battle · ${d.rounds.length} rounds</p>
        <h1 class="btitle">${esc(c.title || `${d.a.name} vs ${d.b.name}`)}</h1>
        <p class="intro">${esc(c.intro || "")}</p>
        <div class="ring-row">
          ${sideHTML(d.a, "a")}
          <div class="tally"><b>${d.aRounds}</b><span>vs</span><b>${d.bRounds}</b><small>rounds won</small></div>
          ${sideHTML(d.b, "b")}
        </div>
        <div class="rounds">${d.rounds.map((x, i) => `
          <div class="round" style="animation-delay:${200 + i * 140}ms">
            <div class="rv ${x.winner === "a" ? "win" : ""}">${esc(x.a)}</div>
            <div class="rmid"><b>Round ${i + 1}: ${esc(x.name)}</b><span>${esc(x.label)}</span>${c.roundLines && c.roundLines[i] ? `<em>${esc(c.roundLines[i])}</em>` : ""}</div>
            <div class="rv ${x.winner === "b" ? "win" : ""}">${esc(x.b)}</div>
          </div>`).join("")}
        </div>
        <div class="card verdict-card"><h3>The verdict</h3><p>${esc(c.verdict || "")}</p>${d.aRounds === d.bRounds && d.winner !== "draw" ? `<p class="note" style="margin-top:8px">Rounds were level, so the higher Group Score took it.</p>` : ""}</div>
        <div class="bacts">
          <button class="btn primary" id="copyBattle">Copy battle link</button>
          <a class="btn ghost" href="/#leaderboard">Leaderboard</a>
          <a class="btn ghost" href="/">Wrap your group and fight</a>
        </div>
        <p class="note" style="margin-top:18px">Rounds compare group totals scaled by group size, so small groups can beat big ones. No member names are used. Viewed ${fmt(d.views)} ${d.views === 1 ? "time" : "times"}.</p>
      </div>`;
    $("#copyBattle").onclick = async () => {
      const url = location.href;
      if (navigator.share && matchMedia("(pointer:coarse)").matches) { try { await navigator.share({ title: c.title || "Group battle", url }); return; } catch { } }
      try { await navigator.clipboard.writeText(url); toast("Battle link copied"); } catch { prompt("Copy this link", url); }
    };
    document.title = `${d.a.name} vs ${d.b.name} · GC Wrapped`;
  } catch (e) {
    r.innerHTML = `<div style="padding:60px 0"><h1 style="font:800 48px var(--display)">This battle doesn't exist.</h1><a class="btn primary" href="/#leaderboard" style="margin-top:20px">See the leaderboard</a></div>`;
  }
}

/* ---------- routing + inputs ---------- */
async function loadShared(id) {
  $("#landing").style.display = "none";
  $("#recap").classList.add("on");
  $("#recap").innerHTML = `<p class="note" style="padding:60px 0">Loading recap...</p>`;
  try {
    const res = await fetch(`/api/recap/${encodeURIComponent(id)}`, { headers: ownerHeaders(id) });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Not found");
    state = { id: d.id, stats: d.stats, ai: d.ai, views: d.views, listed: d.listed, ranks: d.ranks, board: d.board, owner: getOwner(d.id) };
    state.visitor = !state.owner;
    if (state.owner && d.listed && d.board) setMyGroup({ id: d.id, pid: d.board.pid, name: d.board.name });
    showRecap();
  } catch (e) {
    $("#recap").innerHTML = `<div style="padding:60px 0"><h1 style="font:800 48px var(--display)">This recap doesn't exist.</h1><p class="note">The link may be wrong. You can make a new one.</p><a class="btn primary" href="/" style="margin-top:20px">Wrap a group</a></div>`;
  }
}

$("#file").addEventListener("change", e => { readFiles(e.target.files); e.target.value = ""; });
$("#folder").addEventListener("change", e => { readFiles(e.target.files); e.target.value = ""; });
document.querySelectorAll("[data-sample]").forEach(b => b.addEventListener("click", () =>
  run(async () => { const r = await fetch("/sample.json"); if (!r.ok) throw new Error("Couldn't load the sample."); return r.json(); }, { sample: true })));

let dragDepth = 0;
addEventListener("dragenter", e => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { dragDepth++; $("#drop").classList.add("on"); } });
addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; $("#drop").classList.remove("on"); } });
addEventListener("dragover", e => e.preventDefault());
addEventListener("drop", async e => {
  e.preventDefault(); dragDepth = 0; $("#drop").classList.remove("on");
  try { readFiles(await filesFromDrop(e.dataTransfer)); } catch { readFiles(e.dataTransfer.files); }
});

addEventListener("popstate", () => location.reload());

fetch("/api/count").then(r => r.ok ? r.json() : null).then(d => {
  if (d && d.groups > 0) { $("#countGroups").textContent = fmt(d.groups); $("#countFact").hidden = false; }
}).catch(() => { });

const m = location.pathname.match(/^\/r\/([A-Za-z0-9_-]+)/);
const vs = location.pathname.match(/^\/vs\/([A-Za-z0-9_-]+)/);
if (m) loadShared(m[1]); else if (vs) loadBattle(vs[1]); else { heroAnimation(); loadLeaderboard(); }
