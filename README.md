# GC Wrapped

Your Telegram group's year, wrapped. Upload a Telegram chat export (Telegram Desktop's result.json, or the messages.html files from any Telegram desktop app, including the Mac App Store one) and get the stats, AI-written awards and the story of the group's year, with one share link the whole group can open.

Built for Netlify Unwrapped, Week 2 (year in review).

## How it works

- `public/parse-html.js` turns an HTML export (messages.html, messages2.html, ...) into the same shape as result.json. It handles both the Mac App Store and Telegram Desktop HTML formats, joins multi-page exports, and drops the fake replies that topic groups add.
- `public/analyze.js` reads the export in the browser and counts everything: messages, members, busiest day, peak hour, heatmap, replies, reactions, words, emoji. The file never leaves the device.
- About 200 short sample lines plus the stats go to `netlify/functions/wrap.mjs`, which calls Claude Haiku through **Netlify AI Gateway** to write the headline, chapters, awards, top questions, inside jokes and a prediction. Award winners are checked against real member names.
- The finished recap is saved in **Netlify Database** (`recaps` table). Uploading the same export again returns the saved recap with no second AI call.
- `/r/<id>` share links load from the database through `netlify/functions/recap.mjs`, which also counts views and powers the "groups wrapped" counter.
- **Leaderboard** (`netlify/functions/leaderboard.mjs`): the person who made a recap gets a private owner key (kept in their browser, stored hashed in the database). Only they can add the group to the public leaderboard or remove it. Groups rank by most messages, biggest single day and most viewed recap, and each listed recap shows its ranks. The sample group can't be listed, and the server rejects stats that don't look like a real export.

## Deploy

Push to GitHub, then in Netlify choose Add new project, Import an existing project, and pick the repo. The settings in netlify.toml are picked up on their own.

Or from the terminal:

```bash
npm install
npm install -g netlify-cli
netlify login
netlify deploy --prod      # choose "Create & configure a new project"
```

- Your Netlify team must be on a credit-based plan (the free plan works).
- Netlify Database is created on the first deploy because `@netlify/database` is in package.json, and the migration in `netlify/database/migrations` runs before publish.
- AI Gateway switches on after the first production deploy. If the first AI call fails, wait a minute and try again.
- Optional: set `WRAP_MODEL` in the project's environment variables to use another model.

## Files

- `public/` static site (index.html, styles.css, app.js, analyze.js, sample.json)
- `netlify/functions/wrap.mjs` AI Gateway + database write
- `netlify/functions/recap.mjs` share link reads, view counts, counter, ranks
- `netlify/functions/leaderboard.mjs` leaderboard list and owner-only listing
- `netlify/lib/ranks.mjs` rank queries shared by both
- `netlify/database/migrations/` schema (recaps table, then leaderboard columns)
- `scripts/make_sample.py` generates the fictional sample group
