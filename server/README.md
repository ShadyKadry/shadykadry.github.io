# Home reminders (runs on a home server)

Sends Home's daily check-in reminder as a phone notification (Web Push),
at a time that fits the day's shift, and only if you haven't checked in yet.
A second "streak saver" follows about two hours later when the streak is at risk.
If the streak broke but the missed days can still be filled in (7 days), the reminder says so instead.

Weekly: on Sunday at 18:00 it sends next week's free time (Home works it out from your roster and puts it in `reminders.json`), and at 11:00 on the day your weekly review is due (your first day off) a review nudge, unless you already did it. If you're at work then, it waits until 30 minutes after the shift.

It is outbound only: it reads two files from the sync gist and sends to the
browsers' own push services. No ports, no database, no GitHub token.

## How it decides
See [`schedule.mjs`](schedule.mjs) (tested in `../tests/schedule.test.js`):

| Day | Reminder | Streak saver |
|-----|----------|--------------|
| Day off | 20:30 (or your time) | 22:30 |
| Early shift tomorrow | 19:30 | 21:30 |
| Late shift (14–22) | 22:30, after you're home | 00:30 |
| Night shift (22–06) | 20:30, before you leave | none (you're at work) |
| Long night (18–06) | 16:00 | none |
| Springer (Ts, on call) | like a normal day: 20:30 | 22:30 |

"Same time every day" and "Pause" are set in Home → Daily → Reminders.
A day runs until 04:00, the same as in Home.

## What it reads
`reminders.json` (written by Home, not encrypted: push addresses, reminder
settings, last check-in day, streak) and `shift-rhythm.ics` (the shift calendar).
It also holds which daily goals are still open (read, cards), so the reminder can say so. Moods, tags and notes are never in either file.

## Run it
```sh
cp .env.example .env      # fill in the gist and the VAPID keys
docker compose up -d --build
docker compose logs -f    # "started: 1 device(s), … today 2026-12-19: checkin 20:30, saver 22:30"
docker compose run --rm reminders node reminders.mjs --test   # send a test notification now
```
The VAPID key pair: the public half is in `js/remind.js`; the private half goes
only into `.env` on the server. Generate a new pair with
`npx web-push generate-vapid-keys` (then devices turn reminders on again).
