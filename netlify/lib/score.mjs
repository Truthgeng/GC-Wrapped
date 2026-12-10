// Group Score, weight classes and battle rounds, all worked out from a recap's saved stats.
// Only group-level numbers are used here: never member names.

const clamp01 = v => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

export function weightClass(members) {
  if (members < 100) return "small";
  if (members < 1000) return "mid";
  return "large";
}

export function groupNumbers(stats) {
  const t = stats.totals || {};
  const messages = Math.max(1, t.messages || 0);
  const members = Math.max(1, t.members || 1);
  const from = Date.parse(stats.range?.from + "T00:00:00Z"), to = Date.parse(stats.range?.to + "T00:00:00Z");
  const spanDays = Number.isFinite(from) && Number.isFinite(to) ? Math.max(1, Math.round((to - from) / 86400000) + 1) : Math.max(1, t.activeDays || 1);
  const heat = Array.isArray(stats.heat) ? stats.heat : [];
  const night = heat.reduce((s, row) => s + (row || []).slice(0, 5).reduce((a, b) => a + (b || 0), 0), 0);
  const topShare = (stats.topMembers?.[0]?.share || 0) / 100;
  return {
    messages, members,
    perMember: messages / members,
    biggestDayPerMember: (stats.busiestDay?.count || 0) / members,
    reactionRate: (t.reactions || 0) / messages,
    replyRate: (t.replies || 0) / messages,
    questionRate: (t.questions || 0) / messages,
    nightShare: night / messages,
    activeShare: Math.min(1, (t.activeDays || 0) / spanDays),
    topShare,
  };
}

export function computeScore(stats) {
  const n = groupNumbers(stats);
  const parts = {
    activity: Math.round(30 * clamp01(Math.log10(1 + n.perMember) / Math.log10(1 + 200))),
    reactions: Math.round(20 * clamp01(n.reactionRate / 1.0)),
    consistency: Math.round(20 * clamp01(n.activeShare)),
    conversation: Math.round(15 * clamp01(n.replyRate / 0.35)),
    spread: Math.round(15 * clamp01((1 - n.topShare) / 0.9)),
  };
  const score = Object.values(parts).reduce((a, b) => a + b, 0);
  return { score, parts, cls: weightClass(n.members) };
}

const ROUNDS = [
  { key: "perMember", name: "Activity", label: "messages per member", fmt: v => v.toFixed(1) },
  { key: "biggestDayPerMember", name: "Biggest day", label: "messages per member on their busiest day", fmt: v => v.toFixed(2) },
  { key: "reactionRate", name: "Hype", label: "reactions per message", fmt: v => v.toFixed(2) },
  { key: "replyRate", name: "Conversation", label: "of messages are replies", fmt: v => Math.round(v * 100) + "%" },
  { key: "questionRate", name: "Curiosity", label: "of messages are questions", fmt: v => Math.round(v * 100) + "%" },
  { key: "nightShare", name: "Night shift", label: "of messages after midnight", fmt: v => Math.round(v * 100) + "%" },
  { key: "activeShare", name: "Consistency", label: "of days with messages", fmt: v => Math.round(v * 100) + "%" },
];

export function battleRounds(statsA, statsB) {
  const a = groupNumbers(statsA), b = groupNumbers(statsB);
  let aWins = 0, bWins = 0;
  const rounds = ROUNDS.map(r => {
    const av = a[r.key], bv = b[r.key];
    // decide on the numbers people actually see, so 0.79 vs 0.79 is a draw
    const as = parseFloat(r.fmt(av)), bs = parseFloat(r.fmt(bv));
    const winner = as === bs ? "draw" : as > bs ? "a" : "b";
    if (winner === "a") aWins++; if (winner === "b") bWins++;
    return { name: r.name, label: r.label, a: r.fmt(av), b: r.fmt(bv), winner };
  });
  return { rounds, aWins, bWins };
}

const ADJ = ["Midnight", "Diamond", "Restless", "Golden", "Loud", "Sleepless", "Electric", "Lucky", "Wild", "Velvet", "Iron", "Neon"];
const NOUN = ["Degens", "Builders", "Society", "Collective", "Syndicate", "Crew", "Circle", "Guild", "Council", "Hive", "Room", "Squad"];
export function fallbackCodename(seed) {
  let h = 0; for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `The ${ADJ[h % ADJ.length]} ${NOUN[(h >>> 8) % NOUN.length]}`;
}
