// Reads a Telegram HTML export (messages.html, messages2.html, ...) and turns it
// into the same shape as Telegram Desktop's result.json, so analyze() can use it.
// Works with both the Mac App Store Telegram and Telegram Desktop's HTML format.
// Runs fully in the browser, like the JSON reader.

const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const EMOJI_RE = /\p{Extended_Pictographic}(‍\p{Extended_Pictographic})*/u;
const pad = n => String(n).padStart(2, "0");

// Page order: messages.html is 1, messages2.html is 2, and so on.
export const pageNumber = name => {
  const m = /messages(\d*)\.html$/i.exec(name || "");
  return m ? (m[1] ? +m[1] : 1) : null;
};
export const isHtmlPage = name => pageNumber(name) !== null;

// Turns the date tooltip into "2024-11-21T11:23:15" (local time, no zone), like result.json.
export function parseDate(title) {
  if (!title) return null;
  const t = title.trim();
  // Mac App Store Telegram: "21 November 2024, 11:23:15"
  let m = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(t);
  if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(m[1])}T${pad(m[4])}:${m[5]}:${m[6] || "00"}`;
  // Telegram Desktop: "21.11.2024 11:23:15 UTC+01:00"
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(t);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}T${pad(m[4])}:${m[5]}:${m[6] || "00"}`;
  // Anything else the browser can read
  const d = new Date(t.replace(/\s*UTC[+-]\d{2}:?\d{2}.*$/, ""));
  if (!isNaN(d)) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return null;
}

function cleanText(el) {
  if (!el) return "";
  const c = el.cloneNode(true);
  c.querySelectorAll("br").forEach(br => br.replaceWith("\n"));
  return c.textContent.replace(/[ \t]+\n/g, "\n").trim();
}

const child = (el, cls) => [...el.children].find(c => c.classList.contains(cls)) || null;

function mediaOf(body) {
  const wrap = child(body, "media_wrap") || body.querySelector(":scope > .forwarded > .media_wrap");
  if (!wrap) return {};
  const cls = [...wrap.querySelectorAll("*")].map(e => e.className || "").join(" ") + " ";
  const title = (wrap.querySelector(".title")?.textContent || "").trim().toLowerCase();
  const status = (wrap.querySelector(".status")?.textContent || "").trim();
  if (/\b(photo_wrap|media_photo)\b/.test(cls) || wrap.querySelector("img.photo") || title === "photo") return { photo: true };
  if (/\bsticker/.test(cls) || title === "sticker") {
    const e = EMOJI_RE.exec(status);
    return { media_type: "sticker", sticker_emoji: e ? e[0] : undefined };
  }
  if (/\bmedia_voice_message\b/.test(cls) || title === "voice message") return { media_type: "voice_message" };
  if (/\b(media_video_message|round)/.test(cls) || title === "video message") return { media_type: "video_message" };
  if (/\b(animated_wrap|media_animation)\b/.test(cls) || title === "animation" || title === "gif") return { media_type: "animation" };
  if (/\b(video_file_wrap|media_video)\b/.test(cls) || title === "video" || title === "video file") return { media_type: "video_file" };
  return {};
}

function reactionsOf(body) {
  const box = child(body, "reactions");
  if (!box) return undefined;
  const out = [];
  for (const r of box.querySelectorAll(".reaction")) {
    const emoji = (r.querySelector(".emoji")?.textContent || "").trim();
    let count = parseInt((r.querySelector(".count")?.textContent || "").replace(/\D/g, ""), 10);
    // Small counts can show as avatars instead of a number
    if (!count) count = r.querySelectorAll(".userpic, img").length || 1;
    out.push({ type: "emoji", emoji, count });
  }
  return out.length ? out : undefined;
}

function replyTarget(body) {
  const r = child(body, "reply_to");
  if (!r) return undefined;
  const html = r.innerHTML;
  const m = /GoToMessage\((\d+)\)/.exec(html) || /go_to_message(\d+)/.exec(html);
  return m ? +m[1] : undefined;
}

function nextPageOf(doc) {
  const links = [...doc.querySelectorAll(".pagination a, a.pagination")];
  for (const a of links) {
    const href = a.getAttribute("href") || "";
    if (/next/i.test(a.textContent) && isHtmlPage(href)) return href;
  }
  return null;
}

// pages: [{ name, html }]. parse: turns an HTML string into a Document.
export function parseHtmlExport(pages, parse = s => new DOMParser().parseFromString(s, "text/html")) {
  const list = pages.filter(p => isHtmlPage(p.name)).sort((a, b) => pageNumber(a.name) - pageNumber(b.name));
  if (!list.length) throw new Error("No messages.html files found. Pick the messages.html files from your export folder, or drop the whole folder.");

  const messages = [];
  const serviceIds = new Set();
  let name = null, lastFrom = null;
  const have = new Set(list.map(p => pageNumber(p.name)));

  for (const page of list) {
    const doc = parse(page.html);
    if (!doc.querySelector(".history") && !doc.querySelector(".message")) {
      throw new Error(`${page.name} doesn't look like a Telegram chat export.`);
    }
    if (!name) {
      const h = doc.querySelector(".page_header .name, .page_header .text.bold, .page_header .bold");
      name = h ? h.textContent.trim() : null;
    }
    const next = nextPageOf(doc);
    if (next && !have.has(pageNumber(next))) {
      throw new Error(`Your export is split into several files and ${next} is missing. Select every messages.html file together, or drop the whole export folder onto the page.`);
    }

    for (const el of doc.querySelectorAll(".history .message, .page_body .message")) {
      const id = parseInt((el.id || "").replace(/\D/g, ""), 10);
      if (el.classList.contains("service")) { if (id) serviceIds.add(id); continue; }
      if (!el.classList.contains("default")) continue;
      const body = child(el, "body");
      if (!body) continue;

      const dateEl = body.querySelector(":scope > .date, :scope > .pull_right.date");
      const title = dateEl?.getAttribute("title") || "";
      const date = parseDate(title);
      if (!date) continue;

      // "joined" messages are from the same person as the one before, so the name is left out
      const fromEl = child(body, "from_name");
      let from = fromEl ? fromEl.childNodes[0]?.textContent?.trim() || fromEl.textContent.trim() : null;
      if (from) lastFrom = from;
      else if (el.classList.contains("joined")) from = lastFrom;
      if (!from) from = "Deleted Account";

      const fwdBlock = child(body, "forwarded");
      const fwdLabel = child(body, "forwarded_from");
      let forwarded_from;
      if (fwdLabel) forwarded_from = fwdLabel.textContent.replace(/^\s*Forwarded from\s*/i, "").trim() || "unknown";
      else if (fwdBlock) forwarded_from = (child(fwdBlock, "from_name")?.childNodes[0]?.textContent || "unknown").trim();

      const textEl = child(body, "text") || (fwdBlock && child(fwdBlock, "text"));
      const msg = { id, type: "message", date, from, text: cleanText(textEl), ...mediaOf(body) };
      const reply = replyTarget(body);
      if (reply) msg.reply_to_message_id = reply;
      const reactions = reactionsOf(body);
      if (reactions) msg.reactions = reactions;
      if (forwarded_from) msg.forwarded_from = forwarded_from;
      if (/edited/i.test(title)) msg.edited = date;
      messages.push(msg);
    }
  }

  // In topic groups every message "replies" to the topic's opening service message. Those aren't real replies.
  for (const m of messages) if (m.reply_to_message_id && serviceIds.has(m.reply_to_message_id)) delete m.reply_to_message_id;
  messages.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));

  if (!messages.length) throw new Error("Couldn't find any messages in those files. Make sure you picked the messages.html files from a group export.");
  return { name: name || "Your group", type: "private_supergroup", source: "html", messages };
}
