# Changelog

## 1.8.1 (2026-12-23)
- Fix: when a second device joins sync, the synced copy now always wins the first time. Before, a nearly empty device with a recent change could overwrite the real data. A copy of what the device had is kept in the browser.
- To-dos, link tiles, check-in days and reviews that only exist on the joining device are added to the synced data.

## 1.8.0 (2026-12-20)
- **Weekly review** (`#/review`): the last 7 days across all apps, a look back, up to 3 goals for next week (shown on Today), and an **AI coach** question for ChatGPT or Claude with your answer kept.
- **Year in review** (`#/year`): totals, month-by-month bars and an AI-written story of your year.
- **Free time** on Today: your free blocks for the next 7 days, with **Share to myself**.
- Server: a Sunday 18:00 notification with next week's free time, and a weekly-review nudge on your first day off.

## 1.7.2 (2026-12-20)
- Import backup: the file picker no longer greys out files on Android phones, which often save them without a file type. Files the app can't read are still rejected with a message.
- Restoring a backup now asks before replacing what's on this device, like the other apps.

## 1.7.1 (2026-12-20)
- Daylio import: the file picker no longer greys out the export on Android phones, which often save CSV files without a CSV file type. Files that aren't a Daylio export are still rejected with a message.

## 1.4.0 (2026-12-19)
- **Your streaks** on Daily: check-in, reading and studying side by side, with freezes.
- Today's goals use each app's own target (“Read 10 pages 4/10”, “15 cards 3/15”); the tiles show 🔥 streak and progress.
- The reminder mentions what's still open today (“Still open today: 📖 read and 🧠 cards”).

## 1.3.0 (2026-12-19)
- **Daily check-in** (Daylio style): tap a face, pick tags, optional note. Ten seconds. At the top of Today and on the new **Daily** page.
- **Streak** (Duolingo style): 🔥 in the top bar, milestones with a small celebration, and **streak freezes** (one per 7 days in a row, hold 2) so a rough shift week doesn’t break it. A day runs until 04:00.
- **Today’s goals** from your apps: check in, read a few pages, study, log a habit.
- **Last 5 weeks** mood grid and **what makes a good day** (average mood with and without each tag).
- **Reminders** as phone notifications from the home server (`server/`), timed around your shift, only if you haven’t checked in, plus a streak saver later.

## 1.2.0 (2026-12-13)
- **Your links**: add tiles to Today for any website or tool (Settings → Your links, or an `#/add-link?name=…&url=…` address that asks first). Saved in your own data and synced, never in the code.

## 1.1.0 (2026-12-13)
- **App launcher** at the top of Today: tiles for Shift Rhythm, Exam Study, Reading Log, To-dos and Google Calendar, with live hints. The apps got a matching Home button in their top bar.

## 1.0.0 (2026-12-13)
- First release: one page for today across Shift Rhythm, Exam Study and Reading Log (work, habits, study, reading, people), read-only.
- To-dos with lists, roster-aware quick dates (next day off, next shift), repeats (including every day off), filters, edit, done history.
- Sync through Shift Rhythm's gist as `home.json` (encrypted with the same passphrase), backed up nightly by the home server.
- Offline PWA with one icon and shortcuts; dark/light theme; JSON backup.
