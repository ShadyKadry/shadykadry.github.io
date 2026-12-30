# Home

**[Open Home → shadykadry.github.io](https://shadykadry.github.io/)**

One page for today, across all my apps: the shift and when to get up, to-dos, habits, study and reading. Plus a to-do list that knows the shift roster ("next day off", "every day off").

It is the front door to the other apps, which stay separate:

| App | What it does |
|-----|--------------|
| [Shift Rhythm](https://shadykadry.github.io/shift-rhythm/) | Sleep plan, habits, people and goals around the rotating roster |
| [Exam Study](https://shadykadry.github.io/cloud-study/) | ITIL 5 Foundation and Google Cloud ACE: topics, flashcards, reviews on days off |
| [Reading Log](https://shadykadry.github.io/reading-log/) | Pages read, streaks, yearly goal |

## What it shows

| Screen | What you get |
|--------|--------------|
| **Today** | **App launcher** at the top: tap Shift Rhythm, Exam Study, Reading Log, Workout Log, To-dos or Google Calendar, each with a live hint (today’s shift, cards due, the page you’re on, open to-dos). Every app has a Home button in its top bar to come back. Then **Work:** today's shift and times, alarm and leave-for-work time, sleep tips, the next 7 days, and this month's scheduled hours (night, Sunday, holiday). **To-dos** due today or overdue, with a quick-add box. **Habits** for today with targets by shift type. **Study:** exam, days to go, reviews and flashcards due. **Reading:** books in progress and when you'll finish. **People** you're overdue to contact. **This week:** your goals from the weekly review and when the next review is due. **Free time:** your free blocks of 2h+ for the next 7 days (after shifts, commute and sleep), with **Share to myself** (WhatsApp “Message yourself” or anywhere). Each card opens its app. |
| **Weekly review** (`#/review`) | The last 7 days across all apps (shifts, sleep, habits, workouts and records, pages, cards, mood), a short look back, up to 3 goals for next week, and an **AI coach**: one tap copies a question with those numbers, your words and next week’s shifts and free time, and opens ChatGPT or Claude. Paste the answer back and it stays with the review. People’s names never go into the question. |
| **Year in review** (`#/year`) | The year in numbers and month by month (mood, workouts, pages, hours), and a question that has an AI write the story of your year with 3 goals for the next one. |
| **Daily** | A ten-second **check-in** (mood, tags, note) that keeps a **🔥 streak**, with **freezes** for rough shift weeks and **missed days you can still fill in** for a week, **today’s goals** across the apps, a 5-week mood grid, what goes with your better days, **mood by kind of shift** (days off, early, late, nights, the day after a night) from your Shift Rhythm roster, and **reminders** on your phone. On days the Workout Log plan picks, a Workout goal shows up too. |
| **To-dos** | Everything open, grouped: overdue, today, coming up, someday; plus done in the last 7 days. Filter by list (Work, Personal, Study, Home). Edit, delete, untick. |
| **Settings** | **Import from Daylio** (its CSV export becomes check-ins; days you checked in here win), **Everything, for AI** (one Markdown file with every app's data, tokens and keys removed), **Your links** (your own tiles for any website, e.g. a reader or a work portal), which apps are used in this browser, sync status, theme, backup. |

### To-dos
- Lists: Work, Personal, Study, Home.
- Quick dates: **Today**, **Tomorrow**, **Next day off** and **Next shift** (from the roster), or **Someday**. Any exact date under "More".
- Repeat: every day, week, month, or **every day off**. Ticking a repeating to-do adds the next one; done early, it repeats from its due date, otherwise from today.

## How it works

All the apps are served from the same site (`shadykadry.github.io/<app>/`), so they share the browser's `localStorage`.

- **Reading the other apps.** Home reads their saved data and imports their own code for the numbers (for example `/shift-rhythm/js/planner.js` for alarm and leave times), so Home always shows what the app itself would. It **never writes** to another app's data. To log a habit or a study session, open the app.
- **Its own data** (to-dos, theme) is one JSON document under the key `home:v1`.
- **Sync, nothing to set up.** When Shift Rhythm's sync is on in the same browser, Home uses the same secret GitHub gist, token and passphrase, and keeps its data in its own file, `home.json`, encrypted the same way. It syncs on start, when you come back to the page, and a few seconds after each change. Newest copy wins. A device with the wrong passphrase never uploads.
- **Backups.** A home server downloads the gist's files every night into its versioned backup.
- **Offline.** A service worker at the site root stores Home's files and the other apps' modules it imports, so Home opens at once even offline and updates in the background. It answers only for those paths and leaves everything else alone, so each app keeps its own offline worker.

## Daily reminders
Notifications come from a small service on a home server ([`server/`](server/README.md)): it reads `reminders.json` and the shift calendar from the sync gist and sends a Web Push at a time that fits the shift (20:30 on a day off, 19:30 before an early shift, after a late shift, before a night shift), only if you haven’t checked in yet. Two weekly ones too: **next week’s free time** on Sunday at 18:00, and the **weekly review** at 11:00 on your first day off. `reminders.json` holds only push addresses, reminder settings, the last check-in day, the streak, next week’s free blocks and whether this week’s review is done; moods, tags, notes and reviews stay in the encrypted `home.json`.

## Install on your phone
Open [shadykadry.github.io](https://shadykadry.github.io/) in Chrome → menu → **Install app** (or *Add to Home screen*). One icon for everything; long-press it for shortcuts to To-dos, Shift Rhythm and Exam Study.

## Run it locally
```sh
npm start   # http://localhost:5180
npm test
```
`npm start` serves this repo at `/` and the sibling folders `../shift-rhythm`, `../cloud-study`, `../reading-log` at `/<app>/`, the same layout as the live site, so Home can read them.

## How it's built
Plain HTML, CSS and ES modules. No framework, no build step, no dependencies. Tests use Node's built-in test runner. GitHub Actions runs the tests and deploys to GitHub Pages on every push to `main`.

## License
MIT
