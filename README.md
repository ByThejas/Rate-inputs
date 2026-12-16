# Price log

A mobile-first plus/minus ledger. Record an amount against a person by voice or typing.

## Voice commands

Say a name, plus or minus, the amount, then an optional note.

- `Ravi plus 500 for cement`
- `Suresh minus two thousand`
- `Manju plus 1.5 lakh`

Every command opens a check screen before it is saved.

## The day and earlier balances

A day runs from **6 am to 6 am India time**. At 6 am, "Plus today" and "Minus
today" start from zero and each total is carried forward. Nothing is deleted:
older entries stay under **Show older entries**, in Reports and in the logs.

**Add earlier balance** records money owed from before. It counts in the total,
never in a day's plus or minus. By voice: `Ravi old balance plus 5000`.

## Screens

- **Ledger:** people in alphabetical order, with an A to Z strip down the side to jump by letter.
  Columns: Plus, Minus, Total. No combined total.
- **Red alert:** a minus total means that person owes you. They are named, with the
  amount, at the top of the home screen (largest first) and on their own screen.
- **Collect money:** on the alert. Enter what came by UPI, in cash, or both for a
  split payment. The split shows in the entry and in shared logs. By voice:
  `Ravi paid 300 UPI and 200 cash`.
- **Pay date:** on the alert, set when they promised to pay. From 3 days before,
  and while overdue, it is listed first on the home screen and in the morning
  summary. It clears once they have paid up. The app cannot push a notification
  while closed; **Save and add to Google Calendar** makes an event at 10:00 IST
  that can.
- **Person:** each entry with date and time, and the running total.
- **Calendar:** tap two dates for a range, pick one person, see their entries,
  and export it by SMS, WhatsApp or copy.
- **Reports:** daily and weekly (Monday to Sunday) tallies.

The first time the app is opened each day it shows yesterday's totals, and on
Mondays last week's tally too. It does not send notifications, and it remembers
"already shown" per device.

## WhatsApp

On a person's screen, **Send on WhatsApp** builds a daily or weekly log. Edit it,
then **Open WhatsApp** and press send there. The number is optional and is saved
with the person; without it, WhatsApp asks which chat to use. Notes are part of
the message. Nothing is sent automatically.

## Design

A flat dashboard: near-black surfaces, hairline borders, one violet accent,
Inter for text and JetBrains Mono for figures. Dark by default, with light and
match-device options. Phones have a bottom bar with the mic; screens 900px and
wider have a left sidebar instead.

## Where data lives

| Where you run it | Data | Voice |
| --- | --- | --- |
| Claude page | Synced to your Claude account | Claude dictation, where the view supports it |
| Your own website or local file | This browser only, no sync | Browser speech recognition, where supported |

Clearing browser data erases a local copy. There is no export yet.

## Files

    index.html           markup
    css/styles.css       themes and layout
    fonts/               Inter and JetBrains Mono (open font licence)
    js/parser.js         command parser (no DOM)
    js/report.js           daily and weekly sums (no DOM)
    js/message.js          WhatsApp templates and links (no DOM)
    js/store.js          synced and local storage
    js/voice.js          speech input
    js/app.js            screens and interactions
    tests/                 parser, report and message tests
    manifest.webmanifest   install settings for a hosted copy

## Run

    python -m http.server 8000     then open http://localhost:8000
    node --test tests/*.test.js

Phone browsers need HTTPS for the microphone, so host the folder (for example on
GitHub Pages) before testing voice on a phone.
