# Student Union Dashboard

An internal management portal for a university Student Union team — member directory
and org chart, project & task tracking, events, meetings, dashboard notices, a member
registration/approval workflow, and Telegram + email notifications.

**Production:** https://su-dashboard-e7250.web.app (Firebase Hosting)

---

## Stack

| Layer            | Tech                                                            |
| ---------------- | -------------------------------------------------------------- |
| Frontend         | React 19, Vite, `react-router-dom` v7, `react-icons`           |
| Backend          | Firebase — Firestore, Auth, Cloud Functions (v2), Hosting      |
| Abuse protection | Firebase App Check (reCAPTCHA v3) — **monitoring only, not enforced** |
| Notifications    | Telegram bot (per-member DMs) + transactional email (Gmail SMTP via nodemailer) |
| Error tracking   | Sentry (`@sentry/react`)                                       |
| Tests / lint     | Vitest, `@firebase/rules-unit-testing`, Oxlint                 |

No CSS framework — styling is CSS variables + a light/dark theme in `src/index.css`
plus inline styles. There is no TypeScript; the codebase is `.jsx`.

## Features

- **Overview** — the member's own work: Needs you, getting started, my tasks / meetings /
  projects, upcoming events, projects looking for people, highlights, birthdays.
- **Team** — member directory with Grid, Org Chart (drag-to-reassign reporting lines),
  and an admin DB-list view; department/branch/city filters. Admins get a
  **Members | Applications** tab bar (the registration review queue lives there).
- **Projects & Events** — Projects | Events tabs under one menu item (each keeps its own URL).
  Per-project task boards (kanban), progress tracking and archiving; any member can
  **Join** a running project. Each project page has an **Events** tab listing the
  events linked to it, with "Add event" (opens the event form already linked).
  Events can also stand alone; they carry attendees, reminders and **"I'm going"** RSVPs.
  The Events page is All / My events (branch filter only when events span branches), with
  past events behind "See past events"; dated events finish on their own the night after
  (`finishPastEvents`). Event types are managed in Settings.
- **SMART goals** — a project can have a goal, a target number, why it matters and dates; five letters
  show what's still open (never required), and the result is recorded against the target when it's done.
  Admins set the term's aims (Settings → Workflow) and a project says which one it serves; the team
  picker shows how many open projects each person is on; Analytics → Project goals shows targets hit,
  and the monthly highlights and Friday wins mention them.
- **Meetings** — its own menu item: attendees, rooms, reminders and minutes.
- **Add to calendar** — event and meeting details link to Google Calendar or download an .ics file
  (Apple Calendar, Outlook, phones).
- **Chat** — every project and event has its own chat (Chat tab on a project;
  in an event's details). Only its people can read or post — for an event, the
  organisers and everyone going. @mentions, photos (stored in Cloud Storage; inline if Storage
  isn't switched on), unread markers on cards and in the
  sidebar, and a Telegram notification with an "Open chat" button (at most one per chat
  per 10 minutes each; @mentions always).
- **Chat polls** — "📊" in any chat: a question with 2–6 options, live counts, change or take back your vote.
- **In a chat** — react (👍 ✅ ❤️ 😂 🎉 🙏), reply with a quote, pin messages to the top (the item's
  people), search the chat, paste or drop a screenshot, turn a message into a task; "3 new messages"
  on cards, the Chat tab and Needs you, and a "New messages" line where you left off.
- **Project resources** — a Resources tab on each project for the links the team needs (Drive, posters, budgets).
- **Project templates** — admins save a project as a template ("Save as template"); anyone can start a new project
  from it, with its tasks and due dates relative to the new project's due date. Managed in Settings.
- **Meeting minutes** — notes and action items (who / what / by when) on each meeting; items show in the assignee's
  My Tasks, can become a task on a project board, and get a Telegram reminder with a ✔️ Done button the day before.
- **Kudos** — "🙏 Thank" teammates for a done task, a finished project or event, or in general; shown on profiles,
  the dashboard and department pages, with a Telegram message to the person thanked.
- **Birthdays** — this week's birthdays on the dashboard (day and month only); on the day, a Telegram greeting to the
  person and a heads-up to their department.
- **Department pages** — `/app/departments/<name>`: people (with the head an admin picked in Settings →
  Departments), running projects, upcoming events, recent thanks, and the department's Telegram group.
- **Department Telegram groups** — add the bot to a department's group; its head (or an admin) sets
  it up in a private chat: which news to post (a daily morning summary is off unless switched on), language, quiet nights. Members can
  ask the bot `/today`, `/week`, `/tasks` there.
- **Your department** — `/app/your-department`, only for members of a department an admin switched
  tools on for (and admins, who can switch between departments). First tool: **regions** (Foreign
  Affairs): a live map of the regions' community Telegram groups, counted every night by the bot
  (members, joins, activity — never what people write; it posts nothing there), December's Health Map
  as the starting point, the team (deputies, regional managers, heads of region), and a Region field on
  projects and events.
- **Looking after members on Telegram** — a member who blocked the bot is disconnected and asked (in
  Needs you) to connect again; new members get three short tips in their first week; each department
  head gets a private note on the 1st naming who has gone quiet for 30 days.
- **Calendars** — asking for a meeting or scheduling one shows when the people are free (times
  only, never what they're doing) so you pick a free slot; your profile gives a private link that
  Apple Calendar / Google Calendar / Outlook subscribe to, with your SU meetings and events, or
  connects Google Calendar: its busy times count too, and SU items go into a "Student Union" calendar.
- **Requests** — ask someone for a meeting (offering up to three times) or to take on a project.
  They accept or decline in the app or with Telegram buttons; accepting creates it in their name
  (a proposal to their manager when approval is on).
- **End of term** (admins, Settings → End of term) — printable term summary, archive finished work in one go, and pass
  a role (title, org-chart place, direct reports) to the new board.
- **Dashboard notices** (admins) — a message at the top of everyone's dashboard, from a start
  time until a set end or until it's removed; optionally sent on Telegram too.
- **Suggestions** — private to the author and admins. Admins set a status, reply and link what
  came of it; the author hears back (Telegram + Needs you), and a done idea leaves a thank-you
  on their profile.
- **Analytics & Settings** — admin-only. Settings is in tabs (Organisation, Workflow, Admins, Notices and Telegram, End of term); renaming a department, city, campus or event type moves everything that uses it, and removals ask first and can be undone. Each list row shows how much it's used, and a "To set up" list above the tabs names what's missing (departments without a head, heads not on Telegram, unlinked Telegram groups, empty sign-up lists). Analytics shows members by department, recent activity, **website usage** (active members per day, time spent, time by page, busiest hours, phone vs computer, departments, most active members), Member activity with Telegram nudges, and the admin audit trail. Usage is measured first-party (`src/utils/usage.js` → `usage/{uid}_{date}`, no Google Analytics, no cookies): only time with the tab visible and touched in the last 2 minutes counts.
- **Proposals** — any member can *propose* a project/event/meeting; it stays
  `proposed` until a manager (their `reportsTo`) or an admin approves it.
- **Telegram-first** — new events are announced to every linked member once, and the
  bot's messages carry one-tap **"✅ I'm going"** / **"🙋 Join"** buttons. Members who haven't
  connected it can ask for a browser reminder to (at most three; the only browser notification
  the dashboard sends). The dashboard also opens as a Mini App in Telegram (phone, desktop, Web).
- **Data health** (Team, admins) — what to tidy in members, projects, events and meetings, with a
  one-tap Fix (or Fix all) where it's safe.
- **Secret Santa** (temporary, December 2026) — its own page at `/santa`, nothing on the dashboard.
  Anyone with the link joins with a name and a wishlist and gets a personal link; admins (signed in)
  open it, edit or remove people, draw names, shuffle again or remove the pairs, make a new link and end it (which
  deletes everything). Who has whom is server-only — admins can't see it either.

## Architecture

- **`src/context/DataContext.jsx` is the hub.** It opens realtime Firestore
  subscriptions (`onSnapshot`) per collection, mirrors them into React state, and
  exposes CRUD helpers with optimistic local updates (write failures surface as toasts).
  It publishes five narrow contexts so a change re-renders only the screens that read
  it: `useSession()` (who's signed in), `usePeople()` (members, directory, departments,
  settings, applications…), `useWork()` (projects, events, meetings, notices,
  kudos), `useChatState()` (unread chats) and `useActions()` (every write — stable
  functions that never cause a re-render). `useData()` still returns all of them.
- **Recent items only, history on request.** Projects, events and meetings
  load *open* items plus the last 70 days (`src/utils/liveWindow.js`);
  screens that need older ones (archive views, search, analytics, links to an old item)
  call `useHistory()`, which opens the full collections once and returns whether they're
  in. Meetings are private to their people: a non-admin loads only their own, all of them
  (see CLAUDE.md, "Meetings are private").
- **Firebase only.** There is no offline/`localStorage` mode: without
  `VITE_FIREBASE_API_KEY` the app shows a setup screen. Develop against the emulators
  with `npm run dev:emu` (below).
- **Progressive subscriptions by permission.** The public `directory` is always open;
  PII-bearing collections (`members`, `projects`, …) subscribe only once the account is
  **approved**; `applications` only for admins — matching `firestore.rules`.
- **Auth & approval.** A visitor registers → a `pending` application doc is created →
  an admin approves via the `approveMember` Cloud Function, which sets custom claims
  `{ approved: true, admin: <role===Admin> }`. `currentUser` is non-null only for
  approved accounts; **admin status is derived only from the trusted `admin` claim**,
  never from editable document fields.

### Project structure

```
src/
  App.jsx                 Route shell (landing / register / /app)
  main.jsx                Entry (Sentry, providers)
  context/
    DataContext.jsx       Firestore subscriptions + all CRUD + auth (the hub)
    NotificationContext.jsx  Toast/confirm helpers
  firebase/
    config.js             SDK init + isFirebaseConfigured
    auth.js               register/login/approve/reset wrappers
    telegram.js           callable wrappers for the bot
  pages/                  AdminPortal (app shell) + one file per route
  components/             Sidebar, cards, modals, OrgChart, GlobalSearch, …
  utils/                  helpers, orgChart, permissions (pure, unit-tested)
functions/                Cloud Functions: index.js lists them; shared.js (helpers,
                          secrets, guards), members.js, telegram.js, scheduled.js
firestore.rules           Security rules (deny-by-default)
firestore.indexes.json    Composite / collection-group indexes
```

## Local development

### Prerequisites

- Node.js 24 (the Cloud Functions runtime; CI uses it for every job)
- JDK 21+ for the Firebase emulators (`npm run dev:emu`, rules and browser tests)

### Without a Firebase project

```bash
npm run dev:emu
```

starts the Auth, Firestore and Functions emulators (demo project, dummy secrets), seeds
the same test data as the browser tests, and serves the app on localhost:5173. It prints
the sign-in accounts (e.g. `boss@x.com` / `pass1234`, an admin and the owner). Nothing
leaves your machine; data resets on every start.

### Environment

Copy `.env.example` to `.env` and fill in the **public** Firebase web config:

```
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_RECAPTCHA_SITE_KEY=...        # optional; enables App Check
VITE_SENTRY_DSN=...                # optional; error monitoring
VITE_TELEGRAM_BOT_USERNAME=...     # optional; bot username without @, for deep links
VITE_FIREBASE_VAPID_KEY=...        # optional; web-push key (Cloud Messaging → Web configuration)
```

These are compile-time (`import.meta.env.*`). `vite build` **fails fast** if
`VITE_FIREBASE_API_KEY` is missing, so a misconfigured bundle can't ship. Server-side
secrets (SMTP password, Telegram bot token) live in Google Secret Manager and
`functions/.env` — never in this repo.

### Run

```bash
npm install
npm run dev        # Vite dev server (localhost:5173), against the project in .env
npm run dev:emu    # the same, against seeded emulators — no Firebase project needed
npm run build      # production build → dist/
npm run preview    # preview the production build
npm run lint       # oxlint + theme-colour guard
```

## Testing

```bash
npm test           # Vitest unit tests (src + pure functions helpers)
npm run test:rules # Firestore security-rules tests via the emulator (needs JDK 21+)
npm run test:e2e   # Playwright browser tests against the emulators, incl. axe accessibility scans
```

## Cloud Functions (`functions/`)

- **Auth/admin:** `approveMember`, `rejectApplication`, `promoteToAdmin`, `changeMemberEmail`,
  `memberActivity` (Analytics → Member activity: last active, never came back, Telegram linked)
- **Member lifecycle:** `archiveMember` / `restoreMember` (reversible offboarding —
  archiving also revokes claims and disables the Auth account), `deleteMember`
  (permanent; revokes access *before* deleting the doc). Member docs are **not**
  client-deletable — see [CLAUDE.md](CLAUDE.md).
- **Telegram:** `telegramLinkCode` (self-service link, 15 min), `adminTelegramLinkCode`
  (admin-only; a single-use 7-day link to hand to a member who never signs in),
  `telegramWebhook`, `notifyTelegram`, `notifyNewRegistration`, `chatMessageSent` (stamps a
  chat's last message for unread badges and sends its Telegram notifications), `kudosSent` (Telegram to the person thanked),
  `telegramGroupUpdate` (a department group's settings from the dashboard; head or admin)
- **Calendars:** `freeBusy` (active members: when 1–10 people are busy, no titles),
  `calendarLink` (your private subscribe link; new / remove), `calendarFeed` (public HTTP, the
  `.ics` behind that link), `googleCalendarStart` / `googleCalendarFinish` / `googleCalendarStatus` /
  `googleCalendarDisconnect` (connect Google Calendar; needs the `GOOGLE_CALENDAR_SECRET` secret),
  `googleCalendarSync` (every 15 min: SU items into each connected member's Student Union calendar),
  `googleCalendarPush` (the same at once, for one meeting / event the app just saved). Everything
  but `freeBusy`'s SU part is off in code (`EXTERNAL_CALENDARS`, `functions/features.js`): the
  functions stay deployed and do nothing — internal calendar only.
- **Requests:** `requestSent` (tells the person asked, with buttons), `requestDecide` (accept / decline;
  creates the meeting or project in their name)
- **Secret Santa (temporary):** `santa` (public: info / join / update by personal link) and
  `santaAdmin` (admins: list, settings, edit, delete, start, undraw, relink, end). To remove, see the top of
  `functions/santa.js`.
- **Directory:** the app calls `memberChanged` after a member edit that touches the public
  directory (name, role, department, status), so it updates at once; `syncDirectory`
  (hourly) catches anything else and once a day (04:00 Tashkent) reports Auth accounts with
  no member doc.
- **Scheduled:** `archiveCompletedProjects` (every 15 min), `finishPastEvents` (00:15
  Tashkent: archives live events dated before today, and gives legacy projects/events
  with no `status` their default so the app's recent-items queries find them), `weeklyDigest` (Mon 08:00 Tashkent),
  `sendReminders` (hourly; 24h-before meeting reminders, task and meeting-action "due tomorrow"
  reminders, birthday greetings once a day), `pushNudges` (11:20 Tashkent: the browser reminders
  to connect Telegram)

Email is reserved for approvals; everything else goes through the Telegram bot.

## Deployment

CI deploys from `main` after lint, tests, build and the rules tests pass
(`.github/workflows/ci.yml`): **hosting** on every push, **Firestore rules** when
`firestore.rules` changed, **Cloud Functions** when `functions/` changed. To deploy rules +
functions anyway: Actions → CI → *Run workflow* → tick *deploy_backend*. Functions read
`MAIL_USER` / `MAIL_FROM` from the `FUNCTIONS_ENV` repository secret (the contents of
`functions/.env`).

Manual fallback (from a checkout with `functions/.env` and `functions/node_modules`):

```bash
npx firebase-tools deploy --only firestore:rules --project su-dashboard-e7250
npx firebase-tools deploy --only functions --project su-dashboard-e7250
```
