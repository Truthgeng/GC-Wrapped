// Reads a Telegram Desktop export (result.json) and builds the year's stats.
// Runs fully in the browser. Raw messages never leave this file except the
// small sample picked in buildSamples(), which goes to the AI once.

const GROUP_TYPES = ["private_group", "private_supergroup", "public_supergroup", "public_group", "supergroup", "group"];

const STOP = new Set(("a an the and or but if to of in on at for with from by is are was were be been am i you he she it we they me my your our their this that these those so just not no yes do does did dont don't im i'm its it's u ur lol pls please what when where who why how can will would should could get got have has had all any some more one up out about into than then there here also too very really like ok okay oh hey hi guys guy fam bro sir ser now new still need want know see go going make made let us them him her his hers dey de na o oo e abeg wey sha ni ko ka").split(" "));

const EMOJI_RE = /\p{Extended_Pictographic}(‍\p{Extended_Pictographic})*/gu;
const URL_RE = /https?:\/\/([^\s/]+)/gi;

export function textOf(t) {
  if (typeof t === "string") return t;
  if (Array.isArray(t)) return t.map(p => (typeof p === "string" ? p : (p && p.text) || "")).join("");
  return "";
}

export function pickChat(json) {
  if (json && Array.isArray(json.messages)) return json;
  const list = json && json.chats && json.chats.list;
  if (Array.isArray(list)) {
    const groups = list.filter(c => GROUP_TYPES.includes(c.type) && Array.isArray(c.messages));
    if (!groups.length) throw new Error("No group chats found in this export. Export a single group from its menu instead.");
    return groups.sort((a, b) => b.messages.length - a.messages.length)[0];
  }
  throw new Error("This doesn't look like a Telegram export. Use Export chat history and pick the JSON format.");
}

function dayKey(d) { return d.toISOString().slice(0, 10); }
function localParts(s) {
  // Telegram writes local time without a zone: "2026-03-12T21:04:11"
  const y = +s.slice(0, 4), mo = +s.slice(5, 7), da = +s.slice(8, 10), h = +s.slice(11, 13);
  const wd = new Date(Date.UTC(y, mo - 1, da)).getUTCDay();
  return { y, mo, da, h, wd, day: s.slice(0, 10) };
}
function top(map, n) { return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n); }
function clip(s, n) { s = s.replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
function shuffle(a, seed = 1) {
  let x = seed;
  const r = () => ((x = (x * 16807) % 2147483647) / 2147483647);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function analyze(raw) {
  const chat = pickChat(raw);
  const all = chat.messages.filter(m => m.type === "message" && m.date);
  if (all.length < 30) throw new Error("This chat has fewer than 30 messages. Try a busier group.");

  // Year: the year of the latest message, unless it has too little activity.
  const lastYear = +all[all.length - 1].date.slice(0, 4);
  let year = lastYear;
  let msgs = all.filter(m => +m.date.slice(0, 4) === year);
  if (msgs.length < 30) { year = null; msgs = all; }

  const byId = new Map();
  for (const m of all) byId.set(m.id, m);

  const members = new Map();
  const months = new Array(12).fill(0);
  const heat = Array.from({ length: 7 }, () => new Array(24).fill(0));
  const days = new Map();
  const words = new Map(), emoji = new Map(), domains = new Map();
  const totals = { messages: msgs.length, words: 0, photos: 0, videos: 0, voice: 0, stickers: 0, links: 0,
    questions: 0, gm: 0, wen: 0, replies: 0, reactions: 0, forwarded: 0, edited: 0 };
  let mostReacted = null;
  const repliedCount = new Map();

  for (const m of msgs) {
    const name = (m.from || "Deleted Account").trim() || "Deleted Account";
    const p = localParts(m.date);
    const text = textOf(m.text);
    const low = text.toLowerCase();

    let mem = members.get(name);
    if (!mem) {
      mem = { name, count: 0, night: 0, chars: 0, reactionsGot: 0, replyGot: 0, questions: 0, gm: 0, wen: 0, media: 0, first: m.date, days: new Set() };
      members.set(name, mem);
    }
    mem.count++; mem.chars += text.length; mem.days.add(p.day);
    if (p.h < 5) mem.night++;

    months[p.mo - 1]++;
    heat[p.wd][p.h]++;
    days.set(p.day, (days.get(p.day) || 0) + 1);

    if (m.photo) { totals.photos++; mem.media++; }
    if (m.media_type === "video_file" || m.media_type === "video_message" || m.media_type === "animation") { totals.videos++; mem.media++; }
    if (m.media_type === "voice_message") { totals.voice++; mem.media++; }
    if (m.media_type === "sticker") { totals.stickers++; mem.media++; if (m.sticker_emoji) emoji.set(m.sticker_emoji, (emoji.get(m.sticker_emoji) || 0) + 1); }
    if (m.forwarded_from) totals.forwarded++;
    if (m.edited) totals.edited++;

    if (text) {
      const ws = low.match(/[\p{L}][\p{L}\p{N}'’]{2,}/gu) || [];
      totals.words += ws.length;
      for (const w of ws) if (!STOP.has(w) && w.length < 20) words.set(w, (words.get(w) || 0) + 1);
      for (const e of text.match(EMOJI_RE) || []) emoji.set(e, (emoji.get(e) || 0) + 1);
      for (const u of text.matchAll(URL_RE)) { const d = u[1].replace(/^www\./, "").toLowerCase(); domains.set(d, (domains.get(d) || 0) + 1); totals.links++; }
      if (/\?\s*$/.test(text) || /\?/.test(text)) { totals.questions++; mem.questions++; }
      if (/^\s*g+m+\b/i.test(text)) { totals.gm++; mem.gm++; }
      if (/\bwen\b/i.test(text)) { totals.wen++; mem.wen++; }
    }
    if (m.reply_to_message_id) {
      totals.replies++;
      const target = byId.get(m.reply_to_message_id);
      if (target && target.from) repliedCount.set(target.from, (repliedCount.get(target.from) || 0) + 1);
    }
    if (Array.isArray(m.reactions)) {
      const c = m.reactions.reduce((s, r) => s + (r.count || 0), 0);
      totals.reactions += c; mem.reactionsGot += c;
      for (const r of m.reactions) if (r.emoji) emoji.set(r.emoji, (emoji.get(r.emoji) || 0) + (r.count || 1));
      if (text && (!mostReacted || c > mostReacted.count)) mostReacted = { text: clip(text, 160), from: name, count: c, date: p.day };
    }
  }
  for (const [n, c] of repliedCount) if (members.has(n)) members.get(n).replyGot = c;

  const ranked = [...members.values()].sort((a, b) => b.count - a.count);
  const total = msgs.length;
  const shape = m => ({ name: m.name, count: m.count, share: +(m.count / total * 100).toFixed(1),
    activeDays: m.days.size, avgLen: Math.round(m.chars / Math.max(1, m.count)),
    nightShare: Math.round(m.night / m.count * 100), replyGot: m.replyGot, reactionsGot: m.reactionsGot,
    questions: m.questions, gm: m.gm, wen: m.wen, media: m.media, first: m.first.slice(0, 10) });

  const eligible = ranked.filter(m => m.count >= Math.max(15, total * 0.004));
  const by = (f) => eligible.slice().sort((a, b) => f(b) - f(a))[0];
  const pick = (m, value, unit) => m ? { name: m.name, value, unit } : null;

  const nightOwl = by(m => m.night / m.count);
  const replyMagnet = by(m => m.replyGot);
  const crowdFav = by(m => m.reactionsGot);
  const asker = by(m => m.questions);
  const gmKing = by(m => m.gm);
  const longform = by(m => m.chars / m.count);
  const loyal = by(m => m.days.size);

  const dayList = [...days.entries()].sort();
  const busiest = dayList.slice().sort((a, b) => b[1] - a[1])[0];
  // Longest run of consecutive active days
  let streak = { days: 0, from: null, to: null }, cur = 0, curFrom = null, prev = null;
  for (const [d] of dayList) {
    const t = Date.parse(d + "T00:00:00Z");
    if (prev !== null && t - prev === 86400000) cur++; else { cur = 1; curFrom = d; }
    if (cur > streak.days) streak = { days: cur, from: curFrom, to: d };
    prev = t;
  }

  let peak = { wd: 0, h: 0, c: -1 };
  heat.forEach((row, wd) => row.forEach((c, h) => { if (c > peak.c) peak = { wd, h, c }; }));
  const hourTotals = new Array(24).fill(0);
  heat.forEach(row => row.forEach((c, h) => hourTotals[h] += c));
  const peakHour = hourTotals.indexOf(Math.max(...hourTotals));
  const wdTotals = heat.map(r => r.reduce((a, b) => a + b, 0));

  const newcomers = new Array(12).fill(0);
  if (year) for (const m of ranked) if (+m.first.slice(0, 4) === year) newcomers[+m.first.slice(5, 7) - 1]++;

  const stats = {
    v: 1,
    group: { name: chat.name || "Your group", type: chat.type || "group" },
    year,
    range: { from: msgs[0].date.slice(0, 10), to: msgs[msgs.length - 1].date.slice(0, 10) },
    totals: { ...totals, members: members.size, activeDays: days.size },
    perDay: +(total / Math.max(1, days.size)).toFixed(1),
    months, heat, newcomers,
    busiestDay: busiest ? { date: busiest[0], count: busiest[1] } : null,
    streak,
    peak: { weekday: peak.wd, hour: peak.h, count: peak.c },
    peakHour, peakWeekday: wdTotals.indexOf(Math.max(...wdTotals)),
    topMembers: ranked.slice(0, 10).map(shape),
    superlatives: {
      nightOwl: pick(nightOwl, nightOwl && Math.round(nightOwl.night / nightOwl.count * 100), "% of messages after midnight"),
      replyMagnet: pick(replyMagnet, replyMagnet && replyMagnet.replyGot, "replies received"),
      crowdFavourite: pick(crowdFav, crowdFav && crowdFav.reactionsGot, "reactions received"),
      questionMaster: pick(asker, asker && asker.questions, "questions asked"),
      gmChampion: gmKing && gmKing.gm ? pick(gmKing, gmKing.gm, "gms sent") : null,
      essayist: pick(longform, longform && Math.round(longform.chars / longform.count), "characters per message"),
      mostLoyal: pick(loyal, loyal && loyal.days.size, "days active"),
    },
    topEmoji: top(emoji, 8),
    topWords: top(words, 16),
    topDomains: top(domains, 5),
    mostReacted,
  };
  return { stats, msgs, chatName: stats.group.name };
}

// Picks a small, varied set of real lines for the AI to read.
export function buildSamples({ stats, msgs }) {
  const L = 170;
  const line = m => `[${m.date.slice(5, 10)} ${m.date.slice(11, 16)}] ${(m.from || "?")}: ${clip(textOf(m.text), L)}`;
  const withText = msgs.filter(m => textOf(m.text).trim().length > 2);

  const perMember = {};
  for (const tm of stats.topMembers.slice(0, 8)) {
    const mine = withText.filter(m => m.from === tm.name);
    perMember[tm.name] = shuffle(mine.slice(), tm.count).slice(0, 12).map(m => clip(textOf(m.text), L));
  }
  const busy = stats.busiestDay ? withText.filter(m => m.date.startsWith(stats.busiestDay.date)) : [];
  const questions = shuffle(withText.filter(m => /\?/.test(textOf(m.text))), 3).slice(0, 45).map(m => clip(textOf(m.text), L));
  const reacted = withText.filter(m => Array.isArray(m.reactions))
    .sort((a, b) => b.reactions.reduce((s, r) => s + r.count, 0) - a.reactions.reduce((s, r) => s + r.count, 0))
    .slice(0, 12).map(line);

  const byMonth = {};
  for (const m of withText) (byMonth[m.date.slice(0, 7)] ||= []).push(m);
  const timeline = Object.keys(byMonth).sort().map(k => {
    const arr = byMonth[k];
    // busiest day of the month gives the most telling lines
    const dc = {};
    for (const m of arr) dc[m.date.slice(0, 10)] = (dc[m.date.slice(0, 10)] || 0) + 1;
    const hot = Object.entries(dc).sort((a, b) => b[1] - a[1])[0][0];
    const hotLines = arr.filter(m => m.date.startsWith(hot));
    return { month: k, messages: arr.length, hotDay: hot, lines: shuffle(hotLines.slice(), arr.length).slice(0, 6).map(line) };
  });

  return {
    perMember,
    busiestDay: shuffle(busy.slice(), 5).slice(0, 30).map(line),
    questions,
    mostReacted: reacted,
    timeline,
  };
}
