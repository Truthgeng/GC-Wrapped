"""Generate a fictional Telegram group export (result.json format) for the demo.
All names, messages and events are invented."""
import json, random, datetime as dt

random.seed(7)
GROUP = "Lumen Protocol Community"
YEAR = 2026

members = [
    ("Ada | Lumen Mod", "mod"), ("kelechi.eth", "degen"), ("Sora", "builder"), ("Bayo", "degen"),
    ("mina 🌙", "night"), ("Tobi Writes", "writer"), ("0xRuth", "builder"), ("Chidi", "asker"),
    ("Lumen Team", "team"), ("Femi", "degen"), ("Zara", "asker"), ("nnamdi", "fud"),
    ("Yemi", "hype"), ("Kai", "hype"), ("Ifeoma", "asker"), ("Musa", "degen"), ("Halima", "writer"),
    ("pixelpete", "meme"), ("Uche", "asker"), ("Grace", "hype"), ("Dayo", "degen"), ("Seun", "asker"),
    ("lola", "meme"), ("Emeka", "fud"), ("Amaka", "hype"), ("Victor", "asker"), ("Joy", "hype"),
    ("Ken", "degen"), ("Rita", "asker"), ("Obi", "meme"),
] + [(f"user{n}", random.choice(["asker", "hype", "degen"])) for n in range(30)]

weights = [1 / (i + 1) ** 0.85 for i in range(len(members))]
weights[0] *= 1.6  # mod is very active

POOLS = {
    "gm": ["gm", "gm fam", "GM GM", "gm lumen fam ☀️", "gm, who's building today", "gmgm"],
    "asker": ["wen token?", "wen airdrop", "how do I bridge to Lumen?", "is the testnet still live?",
              "where can I check my points?", "why is my claim showing zero?", "does staking lock my tokens?",
              "when is the next AMA?", "is there a mobile app?", "how do I get the OG role?",
              "can someone share the docs link?", "is it safe to connect my wallet here?",
              "what's the snapshot date?", "wen mainnet", "which wallet works best?"],
    "hype": ["LFG 🚀", "this is going to be huge", "Lumen to the moon", "best community on CT honestly",
             "early is early 🔥", "we are so back", "bullish on the team", "chart looking healthy 📈"],
    "degen": ["aped another bag", "who's farming points today", "I'm holding till mainnet", "volume is crazy rn",
              "just bridged 200 USDC", "points multiplier is active, go go", "liquidated again lol",
              "this dip is a gift", "sold too early again 😭"],
    "fud": ["team has been quiet for 3 days", "is this a rug?", "unlocks will dump the price",
            "why did the chart bleed", "no updates this week?", "devs please talk to us"],
    "meme": ["😂😂😂", "ser this is a casino", "me checking the chart every 5 minutes", "certified lumen moment",
             "my wallet: 📉 my faith: 📈", "touch grass anon", "🫡"],
    "builder": ["pushed a fix for the SDK, check github", "the indexer is lagging, looking into it",
                "new docs page for the bridge is up", "testing the points API now",
                "anyone seeing RPC timeouts?", "wrote a small script to track claims"],
    "writer": ["new thread on Lumen's roadmap, go read", "wrote a beginner guide to staking",
               "made a summary of yesterday's AMA", "CT is sleeping on this, thread below"],
    "mod": ["Reminder: admins will never DM you first.", "Please use the support ticket for wallet issues.",
            "Welcome to all the new members 👋", "AMA starts in 30 minutes, set reminders",
            "Fake link removed. Stay safe.", "Docs are pinned at the top.", "Snapshot details are in the announcement channel."],
    "team": ["Testnet v2 is live.", "We'll share the token timeline soon.", "Thanks for the patience everyone, update tomorrow.",
             "Mainnet is live. Thank you for being here from day one."],
    "night": ["still up?", "3am chart watching again", "can't sleep, reading docs", "night shift checking in 🌙"],
}

EVENTS = {  # date -> (multiplier, theme lines)
    "2026-03-12": (9, ["TGE today!!", "price discovery is wild", "who sold at open 😂", "LFG LUMEN 🚀", "chart broke"]),
    "2026-06-20": (6, ["airdrop checker is live", "I got nothing 😭", "eligible!!", "why am I not eligible?", "checker is down"]),
    "2026-08-04": (7, ["is the bridge exploited??", "funds safe?", "team please respond", "price nuking", "don't panic guys"]),
    "2026-11-18": (8, ["MAINNET IS LIVE", "we made it", "proud of this community", "gm mainnet", "first tx done ✅"]),
}

def month_mult(m):
    return [0.5, 0.7, 1.4, 1.0, 0.9, 1.3, 1.0, 1.2, 0.8, 0.9, 1.5, 1.0][m - 1]

msgs = []
mid = 1
start = dt.date(YEAR, 1, 1)
end = dt.date(YEAR, 12, 8)
day = start
while day <= end:
    key = day.isoformat()
    base = 14 * month_mult(day.month) * (0.6 if day.weekday() == 6 else 1)
    ev = EVENTS.get(key)
    n = int(random.gauss(base * (ev[0] if ev else 1), 3))
    for _ in range(max(n, 0)):
        idx = random.choices(range(len(members)), weights)[0]
        name, role = members[idx]
        hour = random.choices(range(24), [1, .6, .5, .4, .3, .3, .6, 1.2, 2, 2.4, 2.6, 2.6, 2.4, 2.4, 2.5, 2.6, 2.8, 3, 3.2, 3.4, 3.8, 3.6, 2.8, 1.8])[0]
        if role == "night" and random.random() < .6:
            hour = random.choice([0, 1, 2, 3, 4])
        t = dt.datetime(day.year, day.month, day.day, hour, random.randint(0, 59), random.randint(0, 59))
        if ev and random.random() < .5:
            text = random.choice(ev[1])
        elif hour < 11 and random.random() < .25:
            text = random.choice(POOLS["gm"])
        else:
            pool = POOLS.get(role, POOLS["hype"])
            text = random.choice(pool)
        m = {"id": mid, "type": "message", "date": t.isoformat(), "date_unixtime": str(int(t.timestamp())),
             "from": name, "from_id": f"user{1000 + idx}", "text": text}
        r = random.random()
        if r < .04:
            m["text"] = ""
            m["photo"] = "(File not included)"
        elif r < .06:
            m["media_type"] = "sticker"; m["sticker_emoji"] = random.choice(["😂", "🚀", "🫡", "🔥"]); m["text"] = ""
        elif r < .07:
            m["media_type"] = "voice_message"; m["text"] = ""
        elif r < .09:
            m["text"] = [random.choice(["docs: ", "thread: ", ""]), {"type": "link", "text": random.choice([
                "https://docs.lumen.example/bridge", "https://x.com/lumen/status/1", "https://github.com/lumen/sdk"])}]
        if mid > 5 and random.random() < .18:
            m["reply_to_message_id"] = random.randint(max(1, mid - 40), mid - 1)
        if random.random() < .12:
            m["reactions"] = [{"type": "emoji", "count": random.randint(1, 9 if not ev else 30),
                               "emoji": random.choice(["🔥", "😂", "❤", "👍", "🫡"])}]
        msgs.append(m)
        mid += 1
    day += dt.timedelta(days=1)

msgs.sort(key=lambda m: m["date"])
for i, m in enumerate(msgs, 1):
    m["id"] = i
# a few service messages
msgs.insert(0, {"id": 0, "type": "service", "date": f"{YEAR}-01-01T00:00:00", "actor": "Ada | Lumen Mod", "action": "pin_message"})

out = {"name": GROUP, "type": "public_supergroup", "id": 999, "messages": msgs}
json.dump(out, open("public/sample.json", "w"), ensure_ascii=False, separators=(",", ":"))
print(len(msgs), "messages")
