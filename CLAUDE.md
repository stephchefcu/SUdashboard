# CLAUDE.md

Architecture, stack, structure and commands are in **[README.md](README.md)** — read it
first and don't duplicate it here. This file covers what the README can't: the
invariants that are load-bearing for security, *why* they're shaped the way they are,
and the traps that have already bitten.

---

## Security invariants — do not "simplify" these away

Each of these exists because the obvious-looking alternative was broken. They are
enforced in `firestore.rules` + `functions/index.js` and covered by
`test/firestore.rules.test.js` (run in CI). **A rules change without a test is not done.**

1. **Privilege comes only from custom claims.**
   `isAdmin` / `role` on a member doc are *editable UI mirrors* and must never be
   trusted. Authorization derives from `request.auth.token.admin` / `.approved` in
   rules, and from `authState.isAdmin` (the claim) in `DataContext`. Never re-derive
   admin from document fields.

2. **`isApproved()` checks the member doc, not just the claim.**
   Revoking a custom claim does **not** invalidate an ID token the client already
   holds (~1h lifetime), and rules read claims straight from that token. Without the
   `isArchived()` doc check, a member archived mid-session keeps full access —
   including member PII — until their token happens to expire. The `get()` path is
   constant (always the caller's own doc), so it is cached per request evaluation:
   one billed read, not one per document scanned.

3. **A missing member doc is deliberately NOT treated as archived.**
   Script-seeded admins can hold a claim without (or before) a member doc; failing
   closed there would lock them out of every collection at once. Pinned by the tests
   `claim but NO doc keeps access` and `NO member doc can still propose`. If you make
   this fail closed, you will lock out the master admins.

4. **Members are not client-deletable — `allow delete: if false`, admins included.**
   Deletion goes through the `deleteMember` callable, which revokes claims, disables
   and deletes the Auth account **before** removing the doc. The reverse order strands
   a live `approved` claim with no member doc, which per (3) reads as "not archived" —
   i.e. full access forever. Do not re-open this rule for convenience.

5. **`proposedTo` is pinned server-side to the proposer's own `reportsTo`.**
   Set at create (`isOwnProposalCreate`) and immutable while `proposed`. Otherwise a
   member routes their own proposal to themselves and approves it instantly, bypassing
   the whole approval workflow. `reportsTo` is admin-managed for the same reason —
   members must not pick their own approver.
   **Approval switches** (`settings/approvals`, Settings → Approvals, admin-only to write)
   can turn approval off per type (projects / events / meetings). A
   missing doc or field means *on*, so the default is the old workflow. When a type is
   off, `isOwnLiveCreate` lets a member create it live — but only in their own name
   (`proposedBy`/`createdBy`/`organizer` = caller, `proposedTo` null, a live
   status only). Announcements were retired on 2026-12-09 (see *Dashboard notices*). While a type is on, this invariant
   holds unchanged. The UI mirror is `needsApproval()` in `src/utils/permissions.js`.

6. **Never hardcode a password minimum.**
   The rule lives in the Firebase console (Authentication → Password policy). The
   client reads it at runtime via `checkPasswordPolicy()` / `getMinPasswordLength()`
   in `src/firebase/auth.js`. A hardcoded copy drifted from the server within minutes
   and produced an unescapable error ("must be at least 8" after the user typed 8).
   Check the live policy any time (read-only, public key):
   ```bash
   curl "https://identitytoolkit.googleapis.com/v2/passwordPolicy?key=<VITE_FIREBASE_API_KEY>"
   ```

7. **Archived members are excluded everywhere**, not just the Team page: `syncDirectory`,
   `weeklyDigest`, `sendReminders`, `notifyTelegram`, `notifyNewRegistration`, global
   search, dashboard staffing counts, analytics. Archive = former member = invisible
   and unreachable.

8. **Admin callables gate on `requireAdmin()`, never on `request.auth.token.admin` alone.**
   Same stale-token problem as (2), on the Functions side: `onCall` checks the ID
   token's signature and expiry, not revocation, so an archived/deleted admin's
   token says `admin: true` for up to ~1h. Before the fix, an archived admin could
   approve a sock-puppet application as Admin in that window (reproduced in the
   emulators). `requireAdmin` re-reads the Auth account (disabled? claim revoked?)
   and the member doc; the decision lives in `functions/guards.js` and is
   unit-tested in `functions/guards.test.js`. Every new admin callable uses it.

9. **No PII in `localStorage`.** Member email/phone/birthDate/telegram must not be
   cached client-side. (The old offline mode that kept data there was removed on
   2026-12-07; `localStorage` holds only UI preferences — theme, remembered views,
   collapsed cards; logout clears the app's `su-*` keys.)

10. **Only the owner changes who is an admin** (since 2026-11-13). The owner is
    `OWNER_UIDS` in `functions/.env` (the `FUNCTIONS_ENV` GitHub secret) — UIDs, not
    emails, because admins can change a member's sign-in email. `requireOwner()` (after
    `requireAdmin`) gates `promoteToAdmin`, `removeAdmin` and `approveMember` with role
    Admin; the decision is `adminChangeDenial` in `functions/guards.js` (unit-tested).
    No owner configured = nobody can add or remove admins (fail closed; existing admins
    keep their rights). An owner can't remove themselves or another owner — owners
    change only in config. Settings → Admins lists the real admins from Auth claims
    (`adminRoster`); `isOwner` in `DataContext` only hides buttons.
    **Since 2026-12-21** the same goes for `changeMemberEmail`, `archiveMember` and
    `deleteMember`, which can each take someone's admin rights or hand over their account (a new
    sign-in email, then a password reset — any admin could take over the owner that way):
    `requireTargetAllowed` (`members.js`) refuses an owner's account, except the owner changing
    their own email, and another admin's unless the caller is an owner. Admin = the target's Auth
    claim, read fresh. The decision is `adminTargetDenial` in `functions/guards.js` (unit-tested);
    `e2e/admin-targets.spec.js`.

11. **A member doc's `uid` / `email` fields are data, never proof of who someone is**
    (since 2026-12-07). Until then a member could edit their own `uid`, and `linkedMember`
    loaded the Auth account it named, so setting it to an admin's (uids are public in
    `directory`) and opening the Mini App signed them in **as that admin** (reproduced in
    the emulators). Now the rules lock `uid` / `id` / `email` on self-edits, and the
    server resolves accounts the other way: from the verified caller (`request.auth.uid`)
    or, for Telegram, only accepts the doc's `uid` when the doc found *from* that account
    is this doc (`memberOwnsAccount`, `functions/guards.js`). After that `member.uid` is
    the verified account. Display names come from the member record too, not from a
    message's `authorName` / a kudos' `fromName`.
    `notifyTelegram` checks the caller's member doc (archived → refused) and only grants
    admin powers (DM anyone, `audience: 'all'`) after a fresh `requireAdmin` (invariant 8).
    **Since 2026-12-21 a member's notice is never their own text:** the server builds it from
    the stored item (`buildNotice`), "X joined project Y" only while the caller is on it
    (`action: 'joined'`, name from their member doc, `notices.joinNoticeText`) and a new
    suggestion only from the caller's own doc, once (`botState/sugnote-<id>`). Anything else a
    non-admin asks for sends nothing; the client's `text` goes out only for admins (nudges).
    "Deleted" is refused while the item still exists. Members get 30 calls per 10 minutes
    (`noticeThrottle`, `guards.js`; `tgThrottle/{uid}`, server-only). `e2e/security.spec.js`.

12. **A member writes only their profile form and notification settings** (since 2026-12-21).
    `isOwnProfileEdit` in `firestore.rules`: the changed keys must be on its allowlist and each
    is size-bounded (`profileFieldsOk`: names ≤ 120, lists ≤ 30 items / 2000 chars, avatar
    300K, `notify` only the known kinds). Every member's browser loads every member doc, so
    one member's 1 MB field slowed the app for all. Only a field being written is checked, so
    an old long value never blocks an edit. Applications use the same bounds; suggestions are
    bounded and keyed too. **A new self-editable member field must be added to the allowlist**
    (and to `profileFieldsOk` with a bound) or the save fails. The inputs carry the limits
    (`src/utils/profileLimits.js`).

### Offboarding model

| Path | Access revoked | Reversible |
|---|---|---|
| **Archive** (`archiveMember`) | Immediately — rules check the doc; Auth account disabled | ✅ `restoreMember` |
| **Delete** (`deleteMember`) | Immediately — revoked *before* the doc is removed | ❌ Auth account deleted, email freed |

`restoreMember` re-grants `approved` but **never** `admin` — re-promotion must go
through `promoteToAdmin` explicitly: Settings → Admins, or the shield button in Team →
DB List, both **owner only** (invariant 10). `removeAdmin` (Settings → Admins, owner
only) takes the claim away but keeps `approved`, revokes refresh tokens and resets the
doc's `isAdmin` / role "Admin" mirrors; the rules see it when the ID token expires
(≤ 1 h), every admin callable at once (`requireAdmin`).

---

## App Check — deliberately NOT enforced

App Check runs in **monitoring mode only**. Do not enforce it without checking metrics
first: as of 2026-07-16 the Firestore metrics showed **92% verified / 8% invalid
(~11K requests/week)**, so enforcing would reject roughly 1 in 12 requests from real
members — most likely those running ad blockers, which block `google.com/recaptcha`
and cannot be fixed from our side. For an internal tool where every user is already an
authenticated, approved member, App Check buys little and risks a full outage.

🚨 **`telegramWebhook` must never have App Check.** It's an `onRequest` called by
Telegram's servers, not a browser; it's protected by its secret header (fail-closed).

---

## Google sign-in — existing members only

"Continue with Google" (`loginWithGoogle` in `src/firebase/auth.js`) signs in to the
*same* Auth account (same uid → same claims and member doc). It needs the Google
provider switched on in the Firebase console (Authentication → Sign-in method). A Google
account with no member account is deleted again on the spot (registration stays the
only way in); an email that already has a password gets `auth/account-exists-with-different-credential`,
and the next password sign-in links Google (`loginAccount`'s third argument). The
popup can't run in cloud sessions (`apis.google.com` is blocked), so the branching is
unit-tested with Firebase mocked (`src/firebase/auth.google.test.js`).

Bot messages link to the exact item: `itemRoute()` (`src/utils/telegramMessage.js`) —
a project's page, or `?open=<id>` on Events / Meetings / Suggestions.

## Telegram linking — active members only

Every members-only broadcast (new events, weekly digest, monthly highlights, admin
"all" notices) goes to member docs that hold a `telegramChatId`. So linking is gated:
`telegramLinkCode` refuses anyone `telegramLinkDenial()` rejects (`functions/guards.js`:
needs an approved/admin claim **and** a non-archived member doc), and the webhook's
`/start` only `update()`s an existing, non-archived, named member doc — it never creates one.
The caller's doc is resolved like the app's `findOwnMember` (`findOwnMemberDoc`: id, then a
`uid` field, then legacy email), skipping nameless stubs, and the link stores that `memberId`.
Until 2026-11-11 it did (`set({merge:true})`), so a registered-but-unapproved account
could link and receive members' news as a nameless stub doc; broadcasts also skip
nameless docs (`isStubMember`) as a backstop.
**One Telegram, one member** (since 2026-12-10): `/start <code>` refuses when that chat is already
linked to *another* active, named member (`chatLinkConflict`, `functions/guards.js`) and keeps the
code for its real owner. A chat on two member docs made `linkedMember` pick either one, so the holder
could act — and get messages — as the other (it happened: a member opened a teammate's link in their
own Telegram). To move a chat: `/stop` there first (it unlinks every doc holding it), then link.
`e2e/security.spec.js`.

## Telegram buttons — a press carries no authority

The bot's inline buttons ("✅ I'm going", "🙋 Join", "✔️ Done" on task reminders) reach `telegramWebhook` as
`callback_query` updates whose `callback_data` is **untrusted** (a modified client
can send anything). So the data only names an action + an item id, and every press
is re-authorised in `handleTelegramPress` via `functions/telegramActions.js`: the
presser is identified by *their own* linked chat id, must be an active approved
member (same bar as `isApproved()`), and the only possible write is adding or
removing **themselves** in one list field of a live item — mirroring the app's
`isSelfRsvp` / `isSelfJoin` rules. "Done" may only mark a task done, by its assignee
or one of the project's people (the set the rules let write tasks). Buttons are built server-side only; never let a
client pass a `reply_markup` through `notifyTelegram`. The all-members "New event"
announcement is server-built text, gated by `mayAnnounce` and stamped once with
`announcedAt` in a transaction.

## Telegram — two-way bot (since 2026-11-13)

Decisions live in `functions/telegramBot.js` (pure, unit-tested); `index.js` does the I/O.
Every press / command is re-authorised from the presser's **own linked chat id**
(`linkedMember`: active member + approved/admin claim), never from the payload.
- **Approve / Deny** (`y|n:<p|e|m|n>:<id>`): proposal notices carry the buttons for the
  routed manager and admins (`showApprovalButtons`, display only); `decideApproval` mirrors
  `canApproveProposal` with the presser's **claims** (announcements: admins only, never your own
  proposal) and sets the app's statuses (`LIVE_STATUS` / deny: `denied`, meetings `cancelled`).
  Then: event announcement, announcement group post, a note to the proposer.
- **Chat replies:** each chat notification's Telegram message id is stored in `tgReplies/{chatId}_{msgId}`
  (server-only, 30 days). A reply there becomes a message in that chat — only by that
  recipient, only while they're still in the chat (`chatReplyDenial` uses `chat.chatMemberIds`,
  i.e. the same set as `canUseChat`) — marked `via: 'telegram'`, then `notifyChatMessage`
  (shared with the `chatMessageSent` callable) tells the others. Text only.
- **/idea** → a `suggestions` doc by the member (one a minute; admins pinged). **/thanks
  @username|name message** → a general kudos with the app's once-a-day id (`create()`, so a
  repeat is refused); several matches → "Which one?" buttons (`t:<id>`, pending in `botState`).
- **Check-in:** `meetingCheckIns` (every 15 min) sends "✅ I'm here" (`h:<id>`) to attendees +
  organiser ~15–20 min before a live meeting, once (`checkInSentAt`); presses fill the
  meeting's `present` list (open from 30 min before to 3 h after). Rescheduling clears both.
- **New action items:** the app calls `actionAssigned` after creating one for someone else; the
  assignee gets it with ✔️ Done. Once per action via a `botState` marker — **don't add server
  fields to `actions` docs**, the rules' `isValidAction` lists their keys and client edits would fail.
- **SU group:** an admin (by claim, Telegram linked) sends `/linkgroup` in the group → chat id in
  `botState/telegramGroup` (server-only), `settings/telegramGroup.linked` (+ `postEvents` /
  `postAnnouncements`, missing = on) for the Settings card; `/unlinkgroup` or the card turns it
  off. New events (with "I'm going") and dashboard notices sent to Telegram (once, by
  `sendNoticeOnce`) are posted there. The bot ignores all other group messages.
- **Morning brief** (`morningBrief`, 08:00 Tashkent daily, `functions/morningBrief.js`): each linked
  member's day — due/overdue tasks and action items (✔️ per item), today's meetings and events —
  only when there's something, once a day (`botState/brief-YYYY-MM-DD`). Off: the message's
  button (`q:off`), `/morning off`, `/settings`, or the profile's "Telegram notifications" card → `members.morningBrief
  = false` (missing = on). `/today` shows it on demand. A ✔️ tap removes only that button
  (`dropPressedButton`).
- **Notification settings:** `members.notify.<kind>` (`events`, `announcements` = admin notices, `chats`, `reminders`,
  `digest`, `social`; missing = on) + `morningBrief`. Bot `/settings` (`s:<key>`) and the profile's
  "Telegram notifications" card write the same fields; `wants()` (`telegramBot.js`) / `wantsNotify()`
  (`src/utils/notifySettings.js`) read them — keep the kinds in step (a unit test compares them).
  Not settings, always sent: approvals, things assigned to you, @mentions, applications (admins),
  meeting check-ins (attendance counts on them).
- **Messages that update themselves:** sent message ids go to `tgMessages` (server-only) under
  `approval_<col>_<id>`, `event_<id>` (DMs + `group`), `app_<uid>`. A decision anywhere (bot or
  website, via `notifyTelegram` / the callables) swaps the buttons for "✅ Approved by …"; a
  cancelled/denied event's announcements are rewritten to "Cancelled"; the group post's button
  shows "N going" (`refreshEventPost`, after a bot RSVP or the app's `rsvpChanged` call).
- **Applications:** new-registration notices to admins carry ✅ Approve / ❌ Reject (`A`/`B` ask,
  `C`/`D` do, `E` back). Admin by **claim** (`linkedMember.isAdmin`). Approving from Telegram is
  always role **Member** (`memberDataFromApplication`: allowlist, valid department, active
  manager only) — the Admin role stays owner-only on the website. `approveApplicant()` is shared
  with the `approveMember` callable.
- **Minutes:** `sendMinutesOnce` (once, `minutesSentAt`): notes + each person's open action items
  with ✔️ Done, when a meeting is marked completed or 2 h after it ended (hourly job). Only meetings
  that ended in the last 3 days — never a burst for old ones.
- **Event reminder:** 2 h before a live event (in `meetingCheckIns`, every 15 min), to everyone
  going + the organiser: time, place, a Google Maps link. Once (`reminder2hSentAt`).
- **Mini App (`/tg`):** the bot's menu button and "📱 Open dashboard" open the site inside Telegram.
  `TelegramEntry` sends Telegram's signed `initData` to `telegramSignIn`, which checks the HMAC
  (`functions/telegramAuth.js`, max 1 h old) and `linkedMember`, then returns
  `createCustomToken(uid)` — the same account and claims as a normal sign-in. Any failure falls
  back to the normal sign-in page. `createCustomToken` needs the functions' runtime service account
  to hold **Service Account Token Creator** (`iam.serviceAccounts.signBlob`) in production.
  Telegram **Web** can show it too (since 2026-12-08): instead of `X-Frame-Options: DENY`,
  Hosting's enforced `Content-Security-Policy` has `frame-ancestors 'self' https://web.telegram.org`
  (X-Frame-Options can't name a site); every other site still can't frame the dashboard
  (`src/securityHeaders.test.js` pins it). `?to=` only accepts `/app…` paths.
- `e2e/telegram.spec.js` and `e2e/telegram-links.spec.js` drive all of this through the emulated
  webhook and callables.

## Telegram — how messages look and arrive (since 2026-11-14)

- **Built on the server, per reader.** Item notices (`notifyTelegram`) come from `functions/notices.js`
  (`buildNotice` + `whyKey`), in the reader's language, from the stored item plus the client's
  `context.changes` (`describeChanges` in `src/utils/telegramMessage.js`; fields in `CHANGE_FIELDS`, kept in
  step on both sides). `changes` is untrusted: `cleanChanges` keeps known fields and short values. The
  client's `text` is only a fallback (other collections, custom notices). An edit of nothing that
  matters (description, notes, progress) sends nothing; a plain change goes only to the item's people,
  not every admin.
- **Language:** `members.lang` (`en` | `uz` | `ru`, missing = English): `/settings` buttons (`l:<lang>`) or
  the profile card. All words live in `functions/i18n.js` (`t()`, `heading()`, `fmtDate()` "Mon 16 Nov");
  Uzbek and Russian were machine-written — a native speaker should read them. Since 2026-12-09 everything
  a member reads is translated: `/help` (`helpText`), command and button replies (the `decide*` functions
  take `lang`; `refusalReply`, `chatReplyRefusal`), `/start` / `/stop`, the Monday digest and the monthly
  highlights (`highlightsText(h, url, lang)` keeps its own words in `highlights.mjs`, shared with the
  dashboard). Someone not linked yet is answered in their Telegram app's language (`langFromCode`); a linked
  member in `members.lang`. A test checks every such key exists in uz and ru. Still English: admin-only
  messages (applications, `/linkgroup`, the group setup menu) and the "/" command menu.
- **The link is a button.** Texts still end in `🔗 Open in dashboard <url>`; `tgSendMsg` turns that into
  "📱 Open" (`delivery.footerToButton`): the Mini App in a private chat, a plain link in a group. Put
  anything that must come after the text *before* that footer (`notices.addWhy`).
- **Quiet hours 22:00–08:00 Tashkent** (`functions/delivery.js`). `deliver()` holds member messages in
  `tgHeld/{memberId}` (server-only; keyboards stored as JSON — Firestore has no nested arrays); `flushHeld`
  (08:00 `morningBrief`, and hourly `sendReminders` as a backstop) sends ones with action buttons as they
  were and the rest as one "While you were away". Timed reminders (meeting check-in, event in 2 h)
  wait for 08:00 unless the thing itself is before then (`waitForMorning`); the 24 h meeting reminder,
  minutes fallback, task/action reminders and snoozes don't run at night. The SU group isn't held.
- **Bundling:** a "changed" notice within 10 min of the last one about the same item edits that message
  (`tgRecent/{uid}_{col}_{id}`, `mergeNotices`: "A → B" + "B → C" = "A → C") — no new ping.
- **Buttons:** ⏰ Remind me tomorrow on task (`z:<project>:<task>`) and action (`x:<id>`) reminders →
  `tgSnoozes/{member}_{t|a}_{id}` (server-only, own open items only), re-sent by `sendSnoozed`.
  🙅 Can't come (`k:<meetingId>`) on meeting reminders and check-ins: invited attendees only, once
  (`botState/cantcome-…`), a note to the organiser. 🗺 Map on the 2 h event reminder.
- `e2e/telegram-messages.spec.js`; pure parts in `notices.test.js`, `delivery.test.js`.

## Telegram — department groups (since 2026-12-07)

The bot can sit in each department's own Telegram group. Pure decisions in `functions/groups.js`
(unit-tested), I/O in `functions/deptGroups.js`.
- **Who's the head:** `departments.headId` (a member id/uid), picked by an **admin** in Settings →
  Departments; the rules already make `departments` admin-write. Never derive it from role text
  ("Head of Events") — `isHeadOf` matches the id only.
- **Joining:** a `my_chat_member` update (bot added) creates `tgGroups/{chatId}` (server-only) with
  `status: 'pending'` and posts a welcome with ⚙️ Set up (`w:s:<chatId>`). Nothing is posted until
  setup is saved. `w:` because `g:` is the RSVP button. Removed from the group → both docs go.
  A supergroup migration moves the doc (`migrate_to_chat_id`).
- **Setup happens in a private chat.** ⚙️ Set up (or `/setup@bot`) in the group, by the head or an
  admin (by **claim**; `setupDenial`), sends them the menu privately: department (a head sees only
  theirs; admins all, plus "the SU group", admins only), what to post, language, quiet nights,
  Save. Presses on menu buttons in the group itself change nothing. `/settings`, `/unlink` too.
- **What it posts** (`POSTS`, all on unless switched off — except the morning summary; `wantsPost`):
  new events (with I'm going), projects, meetings with **3+ people** (one-to-ones stay private), admin
  notices (the `announcements` switch), the Monday digest (`weeklyDigest`), birthdays (the
  `celebrations` switch). **Less noise (since 2026-12-14):** the daily morning summary (`morningBrief`)
  is **off by default** (`off: true` in `POSTS` / `GROUP_POSTS`, `OFF_BY_DEFAULT`; `postOn`: a stored
  true/false wins, missing = the default — so groups that never touched it went quiet) and skipped on
  Mondays when the digest is on (`morningSkipped`); thank-yous are no longer posted one by one — Friday
  wins lists who thanked whom. An item is a
  department's news by `belongsToDept` (`groups.js`, since 2026-12-12), **not** because one of its
  people is on it — that posted a meeting with one Marketing member and two from other departments
  to Marketing's group. A meeting: at least half its people (and 2+) are the department's, whoever
  organised it. A project / event: the department's person runs it (organiser / creator / proposer)
  or at least half its people are the department's. People count once each (uid and email of one
  member are one person, `deptRoster`). The same rule feeds new-item posts, the morning summary,
  `/today` `/week`, event day and Friday wins; only the `/task` picker still offers any project
  with one of the department's people that the sender is on. The dashboard's department page is
  unchanged. Notices go to every group. Each item is posted once per group (`botState/gpost-…` markers).
  `/today` `/week` `/tasks` answer anyone in the group (10 s throttle per group). Names only — no
  phone numbers, emails or birth years go to a group.
- **Since 2026-12-09** (switches `eventday`, `deadlines`, `wins`; the dashboard's copy is
  `GROUP_POSTS`, `src/utils/telegramGroups.js`, a test keeps the keys in step):
  - *Event day:* the 08:00 run posts each of today's department events on its own with I'm going
    (recorded in `tgMessages/event_<id>.groups`, so the count and a cancellation update it); with it
    on, the morning summary leaves events out (`skipEvents`). Once per event and group.
  - *Thursday deadlines* (hourly `sendReminders`, from 12:00; `weeklyPostDue`): next Monday–Sunday's
    tasks of the department's people and an overdue **count** — task names only, never who is behind.
    The head (`departments.headId`, linked) gets the by-person list privately (`deadlineHeadNote`).
  - *Friday wins* (from 17:00): tasks done since Monday by `doneAt`, projects finished
    (`completedAt`), events held, the week's thank-yous (who thanked whom, up to 8), and the top
    finishers by name — nobody else.
    **`doneAt`** is stamped when a task becomes done and cleared when it's re-opened: `withDoneAt`
    in `saveTask` (`src/utils/projectProgress.js`) and the bot's ✔️ Done. Tasks from before have none
    and simply don't count.
  - *`/task`* (a reply in the group, or `/task name`): any linked active member; the picker
    (`v:<id>:<n|x>`, pending in `botState/gtask-<id>`, 15 min) offers only the department's open
    projects the sender may write tasks on (a party, as the rules' `isPartyTo`, or an admin) — only
    the sender's press counts, re-checked in the transaction that writes the task in the app's own
    shape (`newGroupTask`). The replied-to message's author is the assignee if they're linked and on
    that project. Pure parts in `groups.js`, e2e in `telegram-groups.spec.js`.
- **Dashboard:** `tgGroupInfo/{sha256(chatId)[0:16]}` mirrors what the app shows (no chat id — a
  chat id plus the bot token is enough to post as the bot elsewhere), readable by approved
  members; the department page and Settings → Telegram show `DepartmentGroups`. Changes go through
  the `telegramGroupUpdate` callable, which re-checks head-or-admin from **fresh** claims;
  `canManage` only hides controls. Group texts follow the group's language; the setup menu and
  admin-only notes are English.
- **Emulator only:** `recordOutbox` (`shared.js`) writes each outgoing Bot API call to `tgOutbox`
  when `FUNCTIONS_EMULATOR` and a `demo-` project, so e2e can read what the bot said. Never in
  production. `e2e/telegram-groups.spec.js`.

## Telegram — looking after members (since 2026-12-12)

- **A blocked bot is noticed.** Every send goes through `tgSendMsg` (`shared.js`); when Telegram refuses it
  in a way that means the private chat is gone — 403 blocked / deactivated / can't initiate, 400 chat not
  found (`delivery.chatGone`, unit-tested; groups excluded, `my_chat_member` handles those) — `markChatGone`
  removes `telegramChatId` from every member doc holding it and stamps `telegramLostAt`. Until then such a
  member looked "connected" while nothing reached them. The dashboard's Needs you shows "Telegram isn't
  getting your messages" (→ profile, Connect Telegram) while `telegramLostAt` is set and they're not linked;
  `/start` clears it. Data health / the Settings checklist already count them as "not on Telegram".
  `telegramLostAt` isn't rule-protected: it only shows the member a hint. `tgCall` (edits, answers) isn't
  checked. **Emulator only:** `tgFakeFail/{chatId}` (`{ status, description }`) makes sends to that chat
  fail like Telegram (`RECORD_OUTBOX` guard), so e2e can drive it.
- **Welcome tips** (`functions/welcome.js`, pure; I/O `memberCare.sendWelcomeTips`, hourly
  `sendReminders`): three tips after a **new** member connects Telegram — day 1 their department, head and
  its open projects with Join; day 3 upcoming events with I'm going; day 6 the commands. New = `joinDate` at
  most 30 days before `telegramLinkedAt`, so long-time members who connect now aren't "welcomed". Sent
  11:00–20:00, at most two weeks late. State in `tgWelcome/{memberId}` (server-only by the catch-all rule;
  each step claimed in a transaction). "🔕 No more tips" (`q:tips`) sets `stopped`. Translated (`wel.*`).
- **Heads' monthly note** (`functions/quiet.js`, pure; `memberCare.sendHeadQuietNotes`, the 1st from 10:00,
  once per department and month via `botState/headquiet-<deptId>-YYYY-MM`): privately to each linked head
  (`departments.headId`), who in the department took part in the last 120 days but not the last 30 —
  Analytics' "drifting" (meeting check-in `present`, "I'm going" to a held event) plus finished tasks
  (`doneAt`). No data at all is never listed (most of it predates check-ins / `doneAt`), nor the head, nor
  members who joined in the last 30 days. Names and last dates only; nothing when nobody is quiet.
- `e2e/telegram-care.spec.js`; the timed parts are unit-tested (`welcome.test.js`, `quiet.test.js`).

## Your department — regions (since 2026-12-16)

Department-specific tools, built to be reused: `departments.features` (admin-only, e.g. `['regions']`)
switches them on. The sidebar's **Your department** (`/app/your-department`) shows only for members of a
department with tools, and for admins, who get a department switcher and can do what a head does
(`toolDepartments`, `canLead` in `src/utils/regions.js`; server twin `functions/regions.js`).
**Each tool is made for a department** (`TOOL_DEPARTMENTS`, by name: regions → Foreign Affairs only,
the owner's choice 2026-12-17): admins see and can switch on only those, not every department. A
tool already on stays listed (and can be turned off) after a rename. It's a UI limit — `features`
stays admin-write in the rules. Phase 1
of the Foreign Affairs plan (the "Regions proposal" artifact): the map, the bot counting, the team,
December's import. Phase 2 (since 2026-12-17): automatic colours, colours set by hand, notes. Phase 3
(since 2026-12-17): weekly reports, the bot's reminders, summaries and red alerts. Phase 4: monthly members
goals and the month's best head of region. Photos in reports since 2026-12-19. All below. Not built: a "weekly call" column.
- **Belonging comes from the department, so `members.department` is locked on self-edits** (rules;
  the profile form shows it read-only for non-admins). It changes through `setMemberDepartment`
  (`regionsIo.js`): an admin anywhere, or a department's **head** into or out of their own
  department (`moveDenial`, unit-tested); deputies can't. Don't re-open the field — a member could
  then put themselves in Foreign Affairs and read its regions.
- **Who's who:** head = `departments.headId` (admins pick it); deputies = `departments.deputyIds`
  (the head writes them, stored as **uids** because the rules compare them with `request.auth.uid`);
  each region's `managerId` / `headId` (member doc ids) are written by the head, deputies and admins.
  The rules (`isDeptMember`, `isDeptHead`, `isDeptLead`) read the department doc (`headId` matched like a manager, by uid or member doc id); the department's
  members read its regions (query `deptId ==` only — the rules prove it), leads write
  `name / order / managerId / headId` (plus `december` at create). A head of region sees the whole map
  but opens only their own region (UI). Unit words (`units.one/many`): head or deputies.
- **Only while still in the department** (since 2026-12-18, after an audit): a deputy, a regional manager
  or a head of region who's been taken out of the department (or moved by an admin's profile edit) loses
  everything at once — the rules require their member doc's `department` (`isDeptLead`'s deputy path,
  `isRegionPerson`), as do the callables (`R.isLead`, `R.inDept`). `setMemberDepartment` also clears them
  from `deputyIds` and the regions' `managerId` / `headId` (`leavingDept`) and says which regions. A deputy
  whose member doc id isn't their uid can't be matched (`isDeptMember` reads `members/{uid}`).
- **The bot in community groups — counts, never posts, never reads for keeps.** Region groups live in
  `tgRegionGroups/{chatId}` (server-only), **apart from `tgGroups`**, so nothing that posts to
  department groups can reach them; the webhook offers every `my_chat_member` / group message to
  `regionsIo` first. Connecting: a lead presses Connect group → `regionGroupLink` stores
  `regionLinks/{code}` (30 min, single use) and returns `t.me/<bot>?startgroup=<code>&admin=…`;
  the `my_chat_member` from the lead's own Telegram links it at once, and the `/start <code>` Telegram
  then sends in the group links it **from any Telegram account** (since 2026-12-17 — the owner made the link
  on the dashboard and added the bot from a teammate's Telegram; `linkDenial`'s `sameAccount` only for
  the code-less join). Holding the link within 30 minutes is the proof; the lead's DM names who added it,
  and Disconnect undoes a wrong group. The join arrives before the code, so a department welcome may
  already be posted: linking removes that `tgGroups` record (and its dashboard mirror) and deletes the
  welcome by its stored `welcomeMsgId`. The region page also shows the `/start@bot <code>` line, for a
  group the bot is already in. Per message: `regionDays/{region}_{day}` gets counts and an **HMAC hash** of
  the poster (keyed by the webhook secret), deleted after 8 days; never text, names or Telegram ids.
  Joins / leaves also from `chat_member` updates (the bot must be an admin; `ensureChatMemberUpdates`
  adds `chat_member` to the webhook's `allowed_updates` once). **The region doc never holds the chat
  id** (members read it; a chat id plus the bot token is enough to post as the bot).
- **Nightly** `regionCounts` (00:10 Tashkent): Telegram's member count, `regionStats/{region}_{day}`
  (server-only, kept for phase 2's signals), and on the region doc `memberCount`, `last7`, `weekly`
  (26 weeks); a group the bot was removed from keeps its last count and gets `group.lost`.
  `headPosted` compares the head of region's own linked chat id, hashed the same way.
- **December** (`DECEMBER_2026`, `planDecemberImport`): 13 regions with `december { members, october,
  colour, manager, head }`; people are matched only by a **single** unambiguous name, the rest listed
  for the head. Until phase 2 the map's colours are December's (`regionColour`); members show the
  bot's count once there is one, and a big gap to December's number is shown, not read as growth.
- **Automatic colours (phase 2)** — `functions/regionHealth.mjs` (pure ESM, unit-tested in
  `src/utils/regionHealth.test.js`; the app imports it through `src/utils/regionHealth.js`, the bot with `import()`,
  like `highlights.mjs` — **one module, so the map and the bot's alerts never disagree**), worked out **in the app**
  so a changed number or a newly tagged event shows at once. Four
  signals, each good / weak / bad / can't tell: growth over 4 weeks (`weekly`), group life over 7 days
  (`last7`), head of region present (`headSeen` / `headSince`), work done = events tagged with the region
  held in 30 days (`eventsGood`) and, once reports are on and the region has a head, weekly reports on time in
  the last 4 weeks past their due time (`reportsGood` of 4, scaled when fewer are due); no events and no report
  at all is bad. Green: no bad, ≤ 1 weak; red: 2 bad or the group
  silent `silentRed` days (`lastPostDay`); not started: no group / 0 members; fewer than 2 known signals: no
  colour. A signal the bot can't tell (too new, a head not on Telegram — `headTracked`) never counts as bad.
  The nightly count keeps `lastPostDay`, `headSince`, `headSeen`, `headTracked` (`trackPresence`,
  `functions/regions.js`) because `regionDays` lasts 8 days. The head's numbers: `departments.healthRules`
  (leads write, the rules bound each number). **Trial:** `departments.health.startedAt` (a lead presses Start);
  for 28 days only leads and regional managers see automatic colours (`seesHealth`), everyone else keeps
  December's; `openedAt` opens it early; `health: null` turns it off.
- **Colours by hand and notes:** `region.override { colour, until, at, by }` — until the end of the month in
  Tashkent (`overrideUntil`; the rules cap it at 32 days and pin `by` / `at`). The **reason goes in the notes**,
  not on the region doc, because every department member reads the region doc and the head of region must not
  see it. `regions/{id}/notes` — read and written by `canSteerRegion` (rules) / `canSteer` (app): the region's
  manager, the department's leads, admins, **never that region's head of region** (even if they're also a lead).
  Notes are never edited; the author or an admin deletes. Manager / head ids are member doc ids, matched to the
  caller through `isMemberAccount` (id == uid, or the doc's `uid`).
- **The map's layout** (since 2026-12-17): the head, deputies and admins press **Edit map** (Regions tab) and
  move tiles — tap a tile then a spot (a tile there swaps), drag, or arrow keys — and resize the grid
  (3–12 columns, 1–12 rows). Saved for the whole department as `departments.regionMap { cols, rows,
  at: { regionId: [col, row] } }` (rules: `isValidRegionMap` bounds the size only — positions are display,
  `mapLayout` clamps them); "Back to the original" saves `null`, the automatic geography. A region added
  later (or a broken spot) takes the first free cell and the map grows a row, so nobody is left off
  (`mapLayout`, `moveTile`, `resizeMap` in `src/utils/regions.js`, unit-tested).
- **Projects and events** carry optional `deptId` / `regionId` (`DeptRegionFields`, Department
  pre-filled with yours); a region's page lists what names it. The Department page links here.
- **Weekly reports (phase 3)** — `regions/{id}/reports/{week}` (week = its Monday, Tashkent). Settings:
  `departments.reports { startedAt, dueDay, remindDay, remindHour, questions[≤8] }` (leads write; `null` = off;
  `reportRules`); weeks before `startedAt` never count as missing. **The head of region writes** (rules:
  `isMemberAccount(region.headId)`): `draft` → `sent`, editable until approved; `firstSentAt` is stamped once
  and decides "on time" (≤ the end of the due day). **Reviewers = `canSteerRegion`** (manager, leads, admins —
  never the head of region their own): only `sent` → `approved` / `changes` + `reviewNote`; approved is final.
  Only the writer and reviewers read reports, so the server keeps a summary on the region doc,
  **`reportWeeks`** (`summariseReports`: last 8 weeks, `{ week, sent, onTime, status }`), which the colours and
  scores use. After a send / review the app calls `regionReportChanged` (`functions/regionLoopIo.js`): it
  refreshes `reportWeeks` and tells the other side once per state (`botState/rrep-…` markers; "the report is in" once per review round — editing a sent report doesn't ping again) — reviewers
  (the manager, else the leads) "the report is in"; the head of region "approved" / "changes asked". UI:
  Reports tab (leads: every region's week + Waiting for your review + "Remind everyone missing" →
  `regionReportRemind`, ≤ once per 3 h, `botState/rremnow-<dept>`; managers: their regions; a head of region:
  their own card), the region page's Weekly reports card, `?report=<week>` opens one (the bot's links).
- **What to do first (since 2026-12-22).** One module decides what a head of region owes: `reportTodos`
  (`regionHealth.mjs`: last week's and this week's unsent reports, any kept week sent back; nothing due before
  `region.headSince`). The dashboard's Needs you gets rows from `src/utils/regionNeeds.js` — "Send your … report"
  (from 3 days before it's due), "Fix your … report", "Review …" for the same people the bot tells (the manager,
  else the head and deputies; not admins) — from `region.reportWeeks` only, so it reads no reports; only the
  department's own members load its regions there. The Regions tab opens with `MyRegions.jsx`: a head of region's
  own region (report, goal, what to improve while they may see automatic colours), a manager's regions worst first; leads get
  "Needs attention", where `attention()` returns `fixes` (head | connect | manager | remind) and `RegionFixes.jsx`
  draws the buttons. **Remind** = `regionReportRemindOne` (whoever steers that region, `steersRegion`; never
  its own head; once per 3 h, `botState/rremone-<region>`), for the oldest report owed. `updateRegion` stamps
  `headSince { headId, day }` with a new head (rules: `isHeadSinceChange`, only together with the new head); the
  nightly count keeps it.
- **People (since 2026-12-26):** the People tab (`PeopleTab.jsx`, pure `src/utils/regionPeople.js`) shows each
  person to whoever they answer to: the head, deputies and admins get every regional manager (region colours, reports on time,
  reviews waiting and for how long, regions without a head), opening onto their heads of region; a manager gets their
  own heads; a head of region only their own numbers, with no verdict. Built only from what's already loaded — reports, `headSeen`, goals,
  tagged events — so no new data, rules or reads. A new head doesn't answer for weeks due before `headSince`. Who sees whom is
  UI: the region docs behind it are readable by the whole department (reports themselves aren't).
- **Photos in a report** (since 2026-12-19, `ReportPhotos.jsx`): up to 6, each its own doc
  `regions/{id}/reports/{week}/photos/p1…p6` (the id *is* the cap — rules allow only `p[1-6]`; `freePhotoSlot`),
  **not** a field on the report (six inline photos would pass the 1 MiB doc limit, and `isReportShape` stays as
  it is). Same readers as the report; the head of region adds / removes while the report exists and isn't
  approved (the first photo saves a draft); never edited; an admin can remove any. A photo is a Cloud Storage file
  (`path` = `regionReports/{region}/{week}/{uid}/{random}.jpg`, pinned to the writer's own folder — `storage.rules`
  has the twin) or, with no bucket or a failed upload, an inline `photo` data URL ≤ 150K, like chat. Added and
  removed at once, not with the form's Save; the bot's messages don't mention them. Deleting a report (admins)
  leaves its photo docs behind.
- **The bot's weekly loop** — `runRegionLoop`, from the hourly `sendReminders`, decisions pure in
  `functions/regionLoop.js` (unit-tested), all private DMs in the reader's language (`rg.*` in en / uz / ru),
  daytime only (9–21), each once via a `botState` marker: daily `reportWeeks` refresh + **red alerts**
  (`ralert-<region>` keeps the last colour; alert on a turn to red, shown colour incl. an override; only while
  automatic colours are on) to the manager, else the leads; the department's reminder day / hour → heads of
  region whose report isn't sent (`rrem-<dept>-<week>`); Monday 09:00 → each manager's regions and the leads'
  overview (`rsum-`); the 1st from 10:00 → last month's best head of region to the leads, and congratulations
  to the winner (`rbest-<dept>-<month>`). These are work, not settings: not gated by `members.notify`.
- **Goals and the best head (phase 4)** — `region.goals { 'YYYY-MM': members by the month's end }` (leads,
  ≤ 24 months), measured by `region.monthly [{ month, start, end }]` that the nightly count keeps
  (`pushMonthly`: a new month starts from the last month's end). Growth tab: progress per region
  (`goalProgress`: reached / on track — as far along as the month — / behind) and the ranking (`headScore`:
  goal 40, reports on time 35, events 25 — 2 is full —, only the parts known, scaled to 100; no goal → growth,
  10% full). Everyone in the department sees it; leads set this and next month's goals there.
- **Emulator only:** `tgFakeCount/{chatId} { count }` answers `getChatMemberCount` (demo project).
  `e2e/your-department.spec.js`; rules tests "Your department …"; `functions/regions.test.js`,
  `functions/regionLoop.test.js`, `src/utils/regions.test.js`, `src/utils/regionHealth.test.js`.

## Requests — ask someone for a meeting or a project (since 2026-12-07)

A member asks another (profile → "Ask for a meeting or project", or "Ask the head" on a
department page): a meeting offers 1–3 times, a project an optional due date.
`requests/{id}` is created by the requester in their own name, `pending` (rules pin the keys,
`from == uid`, `to != from`); only the two of them and admins read it; the requester may only
**cancel**. **Accepting or declining is server-only** — `requestDecide` (the app) or the bot's
`r:<id>:<0|1|2|a|x>` buttons, both `requestsIo.decide()` — and only **the person asked** may
(not an admin: it creates work in their name). Accepting writes the meeting / project in the
**recipient's** name in one transaction (`itemFromRequest`): live if approval is off for that type
or they're an admin; otherwise `proposed` with `proposedTo` = **the recipient's own `reportsTo`**,
so invariant 5 holds — a request can't be used to skip approval. The requester is invited / on it.
`requestSent` tells the recipient on Telegram (only the caller's own fresh request, once,
`notifiedAt`; at most 5 pings per sender per 10 minutes, `tooManyPings`); the outcome goes back to the requester and the buttons settle (`tgMessages`
`request_<id>`). Pending ones are a Needs you row (Answer; `/app?request=<id>` opens it);
the sender sees theirs in "Your requests" on the dashboard. `e2e/requests.spec.js`.

## Meetings are private — to their people, in the database (since 2026-12-07)

A meeting is readable only by admins, its parties (`organizer`, `proposedBy`, `proposedTo`,
`createdBy`) and its invited `attendees` — by uid, or email for attendees / proposedTo /
createdBy (`canSeeMeeting` in `firestore.rules`). Its action items (`actions`) follow it,
plus their assignee and writer. Until then every approved member could read every meeting
and action straight from Firestore; the pages only hid them.
- **Rules aren't filters**, so a member's meetings come from `ownMeetingQueries`
  (`src/utils/liveWindow.js`): `attendees array-contains-any [uid, email]`, `organizer ==`,
  `proposedBy ==`, `proposedTo in`, `createdBy in` — single-field, each provable by the rule.
  That's their whole list (no date window, no history load — `historyCollections`); admins
  keep the date window and the full-collection history. Actions are only ever queried by
  `meetingId ==` (an open meeting) or `assignee ==` (yours). A new meeting query must be one
  the rules can prove for every result, or it fails as a whole — the rules tests run the
  app's own queries (`ownMeetingQueries`) to pin this.
- Counts of *someone else's* meetings are wrong for a member (they see only shared ones), so
  the profile's "Meetings" tile shows only on your own profile or to admins. Analytics and
  the term handover are admin-only already.
- The server (Admin SDK) is unaffected: reminders, check-ins, minutes and the department
  groups' "meetings of 3+" posts still work from the full collection.
- `e2e/private-meetings.spec.js`.

## Chat — who's in it is defined in three places, keep them in step

A project's chat is its parties (`isPartyTo`); an event's is its parties plus
everyone in `going`; admins can open any. That set is enforced by `canUseChat()`
in `firestore.rules`, mirrored for the UI by `isChatMember()` (`src/utils/chat.js`
— uid/email only, **no** legacy name matching, or the UI would show a chat the rules
refuse) and for notifications by `chatMemberIds()` (`functions/chat.js`). Change one,
change all three, and the rules tests. Messages are never edited (only reactions and
pins change on one, below); the author or an admin deletes. `chatMessageSent` is a callable (not a Firestore trigger, so it runs
in us-central1 whatever the database's region); it acts only on the caller's own,
fresh, not-yet-processed message, so replays and forged calls do nothing.
A chat opens with its newest `CHAT_PAGE` (50) messages; "Load earlier messages" raises
the limit. **Photos are files in Cloud Storage** (since 2026-12-08, `src/firebase/chatPhotos.js`):
the message holds only `photoPath` = `chats/{projects|events}/{itemId}/{uid}/{random}.jpg`, which
the rules pin to the author's own folder under the same chat (`isValidNewMessage(kind, docId)`);
`storage.rules` lets only that author create there (a JPEG < 3 MB, no overwrite), approved/admin
claims read, the author or an admin delete (the app removes the file after the message). Uploads
are up to 1600px. **Fallback:** with no bucket in the build or a failed upload (Storage not switched
on yet — Firebase console → Storage → Get started — or a network error; the SDK's retries are cut
to 10 s) the photo goes inline as before: a data URL in `photo`, shrunk by `compressImage` to
`PHOTO_MAX_CHARS` (120K, `src/utils/chat.js`), capped at 150K by the rules — old messages keep theirs.
Storage rules have no member-doc (archive) check: claims only, and a path reaches only people who
can read the chat. Weekly report photos use the same bucket and the same model (see *Your department*). `e2e/chat.spec.js` covers both ways; the e2e and rules runs start the Storage
emulator (port 9199).
**How it looks and scrolls** (`ChatPanel`, styles under "CHAT" in `index.css`,
`e2e/chat.spec.js`): the project's Chat tab fills the screen height (`fill`); the event
dialog keeps a fixed `height`. Day dividers, bubbles grouped per author (5 min, same day),
your own in a soft accent tint (not solid red), the author's photo by `uid` **or** `id`.
Text goes through `messageParts` (pure, unit-tested): only `http(s)://` and `www.` become
links — never any other scheme — and mentions of you are highlighted. The list stays
pinned to the newest message until **the reader** scrolls (wheel / touch / keys /
scrollbar) — a scroll the browser causes as a photo loads must not unpin it, or the chat
opens above its last message (`overflow-anchor: none` for the same reason); scrolled up,
"↓ N new messages" jumps back. Phones: one "+" for poll / photo, and a double tap or long press on a
message opens its menu — react, Reply, Copy, Pin, Make a task, Delete (the bin stays in the DOM for
screen readers); a tap on a link, photo or quote in it does its own thing. A message has
`touch-action: manipulation`, so a double tap never zooms.
**Make a task** (project chats, since 2026-12-08): a hover icon or the long-press menu on a text
message calls `onMakeTask` — the project page opens its own task form filled in (title = first
line, details = the message, assignee = its author if on the project) and the saved task keeps
`fromMessage`; `ChatPanel` gets the board's `tasks` and shows a "Task · name" chip under that
message. No rules change: the chat's people are exactly who may write the project's tasks.
**Reactions, replies, pins, search** (since 2026-12-08, `e2e/chat-more.spec.js`):
- *Reactions* live on the message: `reactions.{uid}` = up to 6 of `REACTIONS` (`src/utils/chat.js`,
  the same list as `isOwnReaction()` in the rules — a unit test compares them); a member changes only
  their own key. They arrive with the messages already loaded — no extra listener, no Telegram ping.
- *Replies* store `replyTo: { id, author, text ≤ 200 }` at create (`isValidReplyTo`); the quote is a
  snapshot, so it survives the original's deletion.
- *Pins* are `pinnedAt` / `pinnedBy` on the message (`isPinChange`): server time, your own name, by
  the item's people (`isPartyTo`) or an admin — **not** an event's goers. The bar reads them with
  its own `orderBy('pinnedAt')` query (docs without the field never match), so an old pin shows
  without loading the chat back to it.
- *Search* (header 🔍) raises the loaded window to `SEARCH_LOAD` (500) and filters on the client
  (`searchMessages`: every word, accents ignored). A quote / pin / result that's further back loads
  older pages up to 1000 messages (`jumpTo`). Firestore has no full-text search; don't add a
  per-keystroke query.
- *Paste / drop a photo* goes through the same path as the photo button (`takePhotoFile`); a paste
  that also carries text stays a text paste.
**Unread** (`notificationState/{uid}`: `chatSeen` = when, `chatSeenN` = `chatMeta.count` then):
cards, the Chat tab and Needs you show "N new messages" (`unreadCount`; a dot when the count isn't
known), and the chat draws "New messages" above the first message from someone else since then.
`chatMeta` is read **only for the member's own chats**, by id in chunks of 30 (`myChatKeys`) — it
used to listen to the whole collection (every chat ever) on every visit. On the server,
`notifyChatMessage` reads only members who could still get a ping (`worthReading`: not pinged in
the last 10 min unless @mentioned) and "last seen" only for those on Telegram.

## Dashboard notices — replace Announcements (since 2026-12-09)

The Announcements page is gone (`/app/announcements` redirects to `/app`; the old
`announcements` collection is admin-only, kept for the record — new code doesn't read it).
Instead an admin posts a **notice** (`notices/{id}`; Settings → Dashboard notices, or "Post a
notice to everyone" on the dashboard): title, message, Important / Info, a start time and
either "until I remove it" (`endsAt: null`) or a set end. It shows at the top of every
member's dashboard (`NoticeBoard`) while live — members can't dismiss it, by design — and
the bell lists the live ones. Rules: approved members read, admins write (`isValidNotice`
pins the keys); the app subscribes to the newest 30 by `startsAt`.
- **Live** is decided the same way on both sides: `isNoticeLive` in `src/utils/notices.js` and
  `functions/noticeBoard.js` (a unit test compares them). `useNoticeClock` re-renders at the next
  start / end, so a scheduled notice appears without a reload.
- **Telegram is optional per notice** (`telegram: true`). `noticeSent` (callable, `requireAdmin`)
  sends it at once if it's live; a scheduled one keeps `telegramPending: true` and the
  15-minute `meetingCheckIns` job runs `sendDueNotices` (single-field query, no index).
  `sendNoticeOnce` stamps `telegramSentAt` in a transaction first, so it goes out once: DMs
  (`notify.announcements`, quiet hours apply), the SU group (`postAnnouncements`) and
  department groups (their "Admin notices" switch). Editing after it was sent doesn't resend.
- `e2e/notices.spec.js`.

## Suggestions — private, answered, thanked (since 2026-12-09)

A suggestion is read only by its author and admins (rules unchanged; the page says so). An admin
sets a status (`new` → `reviewing` "Looking at it" → `planned` → `done`, or `not-now`), a reply,
and optionally **what came of it** (`outcome`: a project or event). Decided ones sit behind
"See done and “not now”". Saving calls `suggestionAnswered` (`requireAdmin`), which in one
transaction decides and stamps `authorToldAt` (a new answer since the last note,
`ideas.needsTelling`) and `thankedAt` (first time `done`, `ideas.thanksDue`): the author gets a
private Telegram DM in their language, and a done idea leaves a **general kudos on their profile**
from the admin (`{admin}_{author}_general_idea-{id}`, `create()`), naming only the outcome —
never the idea's text, since the idea is private. Not when an admin answers their own idea, not
for an archived author. In the app the author gets a Needs you row ("Your idea: …") until they open
it (`notificationState.ideasSeen`, `hasNewAnswer`). Pure parts: `functions/ideas.js`,
`src/utils/ideas.js`. `e2e/suggestions.spec.js`.

## Secret Santa — temporary, its own link only (since 2026-12-11)

`/santa` is a standalone page (`src/santa/`, no app shell, **nothing on the dashboard** — the
owner asked for no sidebar link, card or Needs you row). No sign-in and nothing tied to member
accounts: anyone with the link joins with a name + wishlist (`santa` callable, `op: join`) and gets
a personal link `/santa#k=<key>` — a random key, only its SHA-256 stored (`tokenHash`); the page
moves it from the URL into `localStorage['santa-key']` (deliberately not `su-`, so a dashboard
sign-out doesn't drop it; it isn't personal data). **Only the organiser** gets the organiser tools
(since 2026-12-21, the owner's choice — another admin had reshuffled after everyone was told their
person): an admin (`requireAdmin`) whose Auth email, read fresh, is in `SANTA_ORGANISERS` or the
default in `santaDraw.js` (`isOrganiser`, unit-tested; the e2e emulator sets `boss@x.com`). Any
other admin is refused and the panel hides itself. The organiser gets the tools on the same page (`santaAdmin`): settings (open, budget, date, time, place), edit / remove,
Start (the draw), Shuffle again, Remove the pairs (`undraw`: deletes `santa/draw`, `startedAt` back
to null, every `giftReady` cleared — the draw isn't kept anywhere), New link (the admin could see that
person's match by opening it — the dialog says not to), End (deletes every santa doc).
- **Who has whom is server-only, admins included.** `santa/draw` holds the pairs; the rules deny
  `santa`, `santaPeople`, `santaThrottle` to every client (tests in `test/firestore.rules.test.js`)
  and `santaAdmin` never returns pairs. Don't add an admin "show pairs" view.
- **The draw** (`functions/santaDraw.js`, pure, unit-tested): a uniform random derangement
  (Fisher–Yates with `crypto.randomInt`, retried until nobody has themselves), no exclusions. After
  the start a joiner is slotted in after a random giver and a removal hands the removed person's
  receiver to their giver — nobody else's person changes.
- Joins are throttled per network (30 per 10 min, an address *hash* in `santaThrottle`) and capped
  at 300 people.
- **Duplicates** (`nameKey` / `sameNames` in `santaDraw.js`: case, accents, punctuation and word
  order ignored): a join with a name already in is refused with `already-exists` until the person
  confirms they're someone else (`sameNameOk`) — most repeats are a lost link; the admin list marks
  the twins ("Same name as another") and says how many.
- **Look:** the red hero, countdown (`santaTime.js`, Tashkent time, unit-tested) and snow
  (`Festive.jsx`; decoration only, off with reduced motion) are in `santa.css` with fixed colours —
  the hero is red in both themes.
- **To remove it:** see the top of `functions/santa.js` — delete the files, the route, the two
  exports and the rules block, then `functions:delete santa santaAdmin` by hand (CI never deletes a
  function). `e2e/santa.spec.js`.

## Links between things (since 2026-12-09)

Whatever names another thing opens it: a search result opens the event / meeting dialog
(`?open=`); people on cards (`AvatarLinks`), in event / meeting details (`PersonChip`) and a
task's assignee open their profile (cards stop the click from opening the card); an event opens
the project it came from; an action item sent to a project and a chat message's "Task" chip
open the task (`/app/projects/<id>?task=<taskId>` scrolls to it and flashes it); a task made from
the chat jumps back to the message (`?tab=chat&msg=`), one from a meeting names the meeting; a
thank-you opens what it was for (`kudosRoute`; an idea's only for its author). A name that isn't
a known member stays plain text. `e2e/links.spec.js`.

## Data loading — recent items, history on request (since 2026-12-07)

`DataContext` doesn't load whole collections for projects / events / meetings
any more. `src/utils/liveWindow.js` (pure, unit-tested) defines, per
collection, a union of **single-field** queries (CI can't deploy composite indexes):
open statuses (`status in [...]`) plus the last `HISTORY_DAYS` (70) by `completedAt`
or `date`, plus proposals. `mergeSources` unions them by id.
Older items load only when a screen calls `useHistory()` (archive views, "See past …",
search, Analytics / engagement, handover, profile stats, a `?open=` or project URL
that names an item not loaded yet): that opens the full collections once for the
session and returns `historyReady`. Rules:
- **A Firestore query never matches a doc that lacks the field.** Legacy projects /
  events with no `status` would vanish from the open-status query, so `finishPastEvents`
  fills the default nightly (`missingStatusFill` in `functions/scheduling.js`).
  Don't add a status-less write path.
- Count-style UI ("See archived projects (n)") shows no number until `historyReady`
  rather than a wrong one; show `LoadingPast` (ui.jsx) while it loads.
- Tasks of a project that isn't loaded are treated as finished (`needsYou`, dashboard
  `openProjectIds`) — an unloaded project is archived or long done by construction.
- **Read data through the narrow hooks**: `useSession`, `usePeople`, `useWork`,
  `useChatState`, `useActions` (all writes; stable, never re-render). A component that
  reads `useData()` re-renders on every change anywhere — avoid it in new code.

## Directory sync

The public `directory` (names/roles/departments for the sign-up form and org chart)
is updated the moment a member edit touches it: `saveItem` / `batchUpdateItems` call
the `memberChanged` callable (`src/firebase/directory.js`, fire-and-forget, approved
claim required, ≤ 50 ids, it re-reads the docs itself so it trusts nothing but the
ids). `syncDirectory` runs **hourly** as a backstop (it used to run every 5 min,
~8.6K full-collection reads a month for nothing) and does the orphaned-Auth-account
report once a day at 04:00 Tashkent. The decisions are pure in `functions/directory.js`.

## Cloud Functions layout

`functions/index.js` is only the manifest — every export comes from a module:
`shared.js` (Admin SDK init, secrets, `requireAdmin` / `requireOwner`, Telegram send,
email, audit), `members.js` (applications, admins, archive / delete / restore,
directory), `telegram.js` (the bot, notifications, chat / kudos callables) and
`scheduled.js` (the timed jobs). Imports go one way: members → shared; telegram →
shared, members; scheduled → shared, telegram. A new function is added to its module
**and** to the manifest — if it's missing from `index.js` it isn't deployed (and a
deploy without `--force` refuses to delete a function that disappeared).

## Monthly highlights — one module, two readers

`functions/highlights.mjs` (pure ESM) computes last month's highlights for both the
dashboard card and the Telegram post on the 1st (`functions/monthlyHighlights.js`,
10:00 Tashkent, once per month via a `botState/highlights-YYYY-MM` `create()` marker,
nothing sent for an empty month). It's `.mjs` so Vite can import it; the CommonJS
side loads it with a dynamic `import()` (not `require(esm)`, so a manual deploy from
an older local Node still works). Keep it free of Node/browser-only APIs.

## Kudos, action items, templates, polls — rules worth knowing

- **Kudos ids are the dedupe.** `kudos/{from}_{to}_{kind}_{item}` is pinned by the rules and
  create-only, so the same thanks exists once (general thanks: item = Tashkent day). Don't switch
  to auto-ids. `kudosSent` notifies only for the caller's own fresh, unprocessed kudos.
- **Meeting action items are top-level `actions/{id}`**, not a subcollection, so "my action items"
  and the reminder query use automatic single-field indexes — CI can't deploy composite /
  collection-group indexes (its key has no index-admin role). Keep new queries on single fields.
  An action sent to a project (`taskId`) is not reminded or listed in My Tasks: the task is.
- **Attendees may edit a meeting's `notes` and nothing else** (`isAttendeeNotesUpdate`); parties
  edit everything as before.
- **Templates are admin-only to write**; `templateId` is a form-only field, never stored on a project.
- **Poll votes** live in `.../messages/{id}/votes/{uid}`: own doc only, option index checked against
  the poll in the rules.
- **Archiving keeps `completedAt`** (`saveProject`): only re-opening a project clears it.
- **Only an admin, the creator or the proposer deletes a project** (since 2026-12-21; rules +
  `canDeleteProject` in `src/utils/permissions.js`). Not every assigned member: anyone may Join a
  running project (`isSelfJoin`), so "assigned may delete" let any member join and delete it.

## Data health — what admins should tidy (Team page)

`src/utils/dataHealth.js` (pure, unit-tested) finds, from data the app already loads: members
with no / a deleted department, managers who left (their proposals then need an admin),
people on live projects / events / open meetings listed **by name or an old id** (the UI shows
them the item but the rules — uid/email only — refuse it; a meeting they can't even see, as
meetings are private) in `assignedMembers` / `attendees` / `createdBy` / `organizer` /
`proposedBy` (`PEOPLE_FIELDS`; `proposedTo` is left alone, it's pinned while proposed), proposals
routed to a former member, two records with one email; and, informational only, no manager / not
on Telegram. `DataHealth` renders it on Team for admins (Edit opens the member editor; Fix
rewrites the reference to the member's account id `uid || id` via a field-level
`saveProject` / `saveEvent` / `saveMeeting` patch, and **Fix all N** runs every safe fix in turn;
Copy link is the admin Telegram link). Action items aren't checked: admins don't load them all. Admins also get one "N things to tidy" row in Needs you
(`/app/team?health=1`). Never use `isAdmin` doc fields here for anything but hiding admins
from "No manager" — it's a hint list, not authorization.

## Browser reminders — only "connect Telegram" (since 2026-12-08)

Web push exists for one message: reminding a member who hasn't connected Telegram to do it.
Everything else goes through the bot — don't add other pushes. `TelegramReminder` ("Remind me in
this browser", under Getting started's Telegram step and on your own profile while not linked;
hidden where the browser has no web push, e.g. inside Telegram) asks permission, registers
`public/firebase-messaging-sw.js` (dependency-free: shows data-only pushes, a tap opens a link
on this site only) and stores the FCM token in `pushSubs/{uid}` (`src/firebase/push.js`; rules:
own doc, keys `tokens` (1–5) + `updatedAt`). `pushNudges` (daily 11:20 Tashkent, `scheduled.js`)
decides with `functions/pushNudge.js` (pure, unit-tested): first 2 days after opting in, then
weekly, **3 at most**; linked to Telegram, archived or no member doc → the subscription is deleted.
What it sent is in `pushNudges/{uid}`, server-only, so a client can't reset its count. Dead tokens
are dropped. `VITE_FIREBASE_VAPID_KEY` (optional) — else the SDK's default key. In the emulators
there's no FCM: `window.__SU_PUSH_TEST__` makes the opt-in store a fake token
(`e2e/telegram-reminder.spec.js`); production builds drop that branch.

## Add to calendar (since 2026-12-08)

Event and meeting details offer "Google Calendar" (a template link) and "Apple / Outlook (.ics)"
(`AddToCalendar`, `src/utils/calendar.js`, pure, unit-tested). Times are Tashkent wall-clock, so
they're converted to UTC (`Z`) and every calendar shows them in the reader's zone; no time = all
day, no end = an hour. Nothing for cancelled / denied / undated items; events show it only while
upcoming, meetings not when proposed or completed.

## Calendars — pick a free time, subscribe from your phone (since 2026-12-12)

Phase 1 (SU busy time, the picker, the subscribe link) and Phase 2 (connect Google, below);
Phase 3 (an Apple iCloud link) isn't built.
- **Outside calendars are OFF, in code — internal calendar only** (since 2026-12-14, the owner's
  choice). `EXTERNAL_CALENDARS = false` in `src/utils/features.js` and its twin `functions/features.js`
  (a unit test keeps them equal). **There is deliberately no Settings switch**: the owner wants only
  Claude (a commit, which CI deploys) to turn it on, never an admin from the app — don't add one, and
  don't read it from a Firestore doc admins can write. It covers Connect Google Calendar, the
  subscribe link and "Add to calendar"; the free-time picker (SU meetings / events, `freeBusy`) works
  either way. While off: the app hides the buttons and the profile card and sends no `pushCalendar`;
  the server decides for itself — `googleCalendarStart` / `Finish` and `calendarLink` refuse
  (`failed-precondition`), `googleCalendarSync` / `Push` return at once, `freeBusy` skips Google busy
  times, `calendarFeed` serves an **empty** calendar (phones drop the entries; keys kept). Nothing is
  deleted: connections and links stay, Status / Disconnect still work (a connected member sees
  "Turned off for now" + Disconnect), so turning it on resumes. **To turn it on:** set both constants
  to `true`, un-comment the calendar topic (and the `.ics` row) in `docs/guide/guide.html`, `npm run
  guide`, push. **Tests:** emulator-only hooks turn it on so the code stays tested —
  `e2eFlags/calendars { external: true }` for the functions (only with `FUNCTIONS_EMULATOR` and a
  `demo-` project) and `window.__SU_EXTERNAL_CALENDARS__` for the app (only in a `VITE_USE_EMULATORS`
  build). `e2e/calendar.spec.js` uses them and checks the real default (off) last. Pure parts in `functions/calendar.js` and
`src/utils/availability.js` (unit-tested), I/O in `functions/calendarIo.js`.
- **Free/busy says when, never what.** `freeBusy` (callable; an approved/admin claim **and** a
  non-archived member doc, `requireActive`) returns, for 1–10 people and up to 28 days, merged busy
  ranges and all-day dates from the meetings and events they're on (`peopleOn`: organiser,
  proposer, attendees / assigned / going; cancelled and denied don't count; no time = all day, no
  end = an hour). No titles, places or ids ever leave it — meetings are private (see above), so
  this is the only way a member learns anything about someone else's meetings, and it must stay
  times-only. A former member or unknown id gets an empty calendar. Queries are `date >= & <=`
  (one field, no index).
- **The picker** (`AvailabilityPicker`): 08:00–22:00 start times every 30 min (no working-hours
  setting, by the owner's choice), a length, a week at a time up to 8 weeks ahead (seven day tiles
  with a "how free" bar; it opens on the first day with times left), the times grouped by morning /
  afternoon / evening; busy times are faded (dashed) and disabled. Used by "Ask for a meeting" (`Requests.jsx`, up to 3 picks — replaced the old typed
  options) and the meeting form's "Find a time when everyone's free" (you + the attendees picked so
  far; one pick fills date / starts / ends). When editing a meeting, its own time isn't busy (`skipMeeting` — leaving one out only frees time).
  If `freeBusy` fails, everything shows free with a note — the form still works.
- **Subscribe link** (profile → "Your calendar", own profile only): `calendarLink` returns
  `calendarFeed?k=<key>` (+ a `webcal:` copy for Apple). The key is 32 random bytes, stored as
  `calendarFeeds/{key}` → member and `calendarFeedOwners/{memberId}` → key (both server-only by the
  catch-all rule); "New link" (`reset`) deletes the old key, so it 404s at once. `calendarFeed`
  (`onRequest`, no auth — the key *is* the auth, like any calendar subscription) serves the
  member's own meetings and events from 30 days back to 180 ahead as `.ics` (proposals
  `TENTATIVE`), 404 for an unknown key or an archived / missing member, and stamps
  `lastFetchedAt` (shown on the card). Calendar apps refresh it themselves (Google: every few
  hours; Apple: as set).
- **Google Calendar** (Phase 2, since 2026-12-13; pure `functions/googleCal.js`, HTTP only in
  `functions/googleApi.js`, I/O `functions/googleCalIo.js`). Profile → "Your calendar" →
  Connect: `googleCalendarStart` (own member, active) stores a one-time `gcalStates/{state}` and
  returns Google's consent URL; Google returns to **`/calendar/google`** (the redirect URI set in
  Google Cloud → Google Auth Platform → Clients; `GoogleCalendarReturn`), which sends code + state
  to `googleCalendarFinish`: the state is used once, only by the uid that made it, within 15 min.
  Scopes: `calendar.freebusy` (required — Google lets people untick it) and `calendar.app.created`
  (optional, `canWrite`): a separate "Student Union" calendar the app makes and owns; it can't
  read or change anything else. The refresh token is in `gcalTokens/{memberId}`, **AES-256-GCM
  sealed** with a key derived from the `GOOGLE_CALENDAR_SECRET` (the OAuth client secret, in
  Secret Manager — rotating it means everyone reconnects). `freeBusy` adds connected people's
  Google busy times (`googleBusy`, primary calendar only, times only; failures are left out).
  `googleCalendarSync` (every 15 min, and once on connect) writes each member's own SU items
  (7 days back, 120 ahead) to their calendar with stable ids (`eventId`), only what changed
  (`synced` hashes); an archived / missing member's connection is cancelled (calendar deleted,
  token revoked). "Disconnect" does the same. **Instant updates:** after a meeting / event save, delete
  or "I'm going" the app calls `googleCalendarPush` (`pushCalendar`, fire-and-forget) with the item and
  its people *before* the change (someone taken off, a deleted item); the server adds the item's people
  now, lets only someone on it (or an admin) ask (`mayPush`), and syncs just those connected members —
  it says nothing about who is connected. Changes made on the server (bot buttons, accepted requests)
  still wait for the 15-minute run. Revoked in Google → `error: 'revoked'`, the card
  asks to connect again. The client id is in `googleCal.js` (public). The app is **unverified**:
  members see Google's warning, and Google serves 100 people in total, so `gcalEver` counts
  everyone who ever connected and new connections stop at 95. Google's consent screen needs the
  public **`/privacy`** page (`src/pages/Privacy.jsx`) — keep it true to what's stored.
  **Emulator only:** `googleApi.fake` (demo project) never calls Google: `gcalFake/{memberId}`
  holds test busy times and the written events; codes `fake-ok` / `fake-denied`.
- `e2e/calendar.spec.js` (and the picker in `e2e/requests.spec.js`).

## SMART goals on projects (since 2026-12-14)

The SMART framework, **projects only, a nudge — never required** (the owner's choice).
Pure parts in `src/utils/smart.js` (unit-tested). Optional project fields: `goal` (what done looks
like), `targetValue` + `targetUnit` ("20 stalls"), `actualValue` (the result, recorded when it's
finished), `why` (why it matters), `aimId` (the term aim it serves) and `startDate`; `dueDate` is
the existing field. `smartCheck(p, aims)` lights S / M / A (someone on the team) / R (an aim **or**
a why) / T (a due date, the start not after it). `SmartCheck` (five letters) shows in the project
form's "Goal" section, on proposal cards (so the approver sees what's missing) and in the project
page's goal panel (`SmartGoal`: goal, term aim, why, target against the result, "Edit goal", "Add
the result"). Cards show "Target: 20 stalls" / "Hit: 22 of 20 stalls · 110%". Needs you asks a
project's people for the result (`needsResult`: finished in the last 30 days, a target, no result
yet; `recordResult`). No rules change (projects have no key list). `e2e/smart.spec.js`.
- **Term aims** (Phase 2): what the SU wants this term ("More first-years at societies"), set by
  admins in Settings → Workflow (`AimsCard`, the shared `NameList`) and stored as
  `settings/aims.list: [{ id, name }]` — `settings` is readable without sign-in (the sign-up form
  needs it), so aims are public text: fine for aims, never put anything private there. Projects
  store the **id** (`aimId`), so a rename writes nothing else; removing a used aim asks first and
  Undo puts it back with the same id. A removed aim reads as none (`aimOf`). `useAims()` reads them.
  Each row shows its usage, "No projects yet" for an aim nobody works on.
- **Workload hints** (Phase 3): `MemberPicker`'s optional `hint(member)` / `hintNote` (don't fork the
  picker); the project form passes "· 3 projects" = open projects each person is already on
  (`openProjectCounts`, `src/utils/workload.js`, the edited project left out). Projects only —
  tasks are subcollections, and counting them across projects would need a collection-group query.
- **Results** (Phase 3): Analytics → "Project goals" (`ProjectGoalsPanel`, `goalStats`: targets hit
  of results recorded, results missing, SMART ✓ count, by term aim, latest results; 90 / 180 / 365
  days). Monthly highlights list "🎯 Targets hit" (`targetHitText`, `highlights.mjs`) and the Friday
  wins add "🎯 target hit: 22 of 20 stalls" to a finished project (`targetHit`, `groups.js`,
  `g.winsHit` in en / uz / ru). The three wordings are twins — `functions/highlights.test.js`
  compares them with `resultOf`.

## Task board — checklists and a quiet Done column (since 2026-12-17)

Pure parts in `src/utils/taskBoard.js` (unit-tested), UI in `ProjectDetail.jsx`.
- **Checklist** = `task.checklist: [{ id, text, done }]` (≤ 30 steps, 200 chars; `cleanChecklist`),
  edited in the task form or right on the card: the list is open by default (collapsible), ticked there,
  "Add a step" saves at once, and a card with no steps has a checklist icon next to edit. Steps are **not tasks**: no
  owner, date, reminder or bot notice, and they **don't move project progress** — that stays whole
  tasks (`progressFromTasks`). Don't count steps there. No rules change (task docs have no key
  list). Templates keep the step texts (`steps`), created unticked.
- **Done column** shows the newest `DONE_SHOWN` (5) by `doneAt` as one-line cards (title, who,
  Thank); the rest behind "Show N older". A `?task=` link to an older one still shows it (`keepId`).
- `e2e/task-board.spec.js`.

## Comfort features — how they're meant to work

- **Undo** (`undoable` in `NotificationContext`): `done(msg, undo)` after a write that can be reverted
  (Done, I'm going); `later(msg, run)` for approvals — the write waits out the ~6 s Undo window,
  because approving an event announces it to everyone and that can't be recalled. Pending ones
  flush on `pagehide`. The Needs-you row hides while it waits.
- **Remembered views** (`useRememberedView`): a page's tab / scope / filter in `localStorage`
  (`su-view:*`) — UI preferences only, never personal data. Pass `allowed` so a stale value falls
  back; detours (archive views) aren't remembered; a URL param (`?scope=all`) wins.
- **Loading**: `AdminPortal` renders `PageSkeleton` (ui.jsx) instead of the routes until
  `dataReady`, so pages never flash "No projects yet".
- **Attendance & engagement** (Analytics, `src/utils/engagement.js`): meeting attendance only from
  meetings with a Telegram check-in (`checkInSentAt` / `present`, since 2026-11-13) — "no data"
  never counts as "absent"; events count "I'm going". Drifting = took part before, nothing in 30 days.
- **Repeating meetings** (`src/utils/recurrence.js`): one meeting doc per date sharing a `seriesId`
  (+ `repeat`), so rules, reminders, check-ins and minutes stay per meeting. Only for new, live
  meetings (a proposal would need each approved); only the first sends the Telegram notice
  (`silent`). The details dialog can delete the later repeats.

## User guide (PDF) — website menu + bot `/guide`

`public/SU-Dashboard-Guide.pdf` is served by Hosting (public: anyone with the link — it holds only
made-up test data and instructions) and linked from the sidebar ("User guide"); the bot's `/guide`
sends it with `sendDocument` (Telegram fetches the URL) and answers anyone, linked or not.
**Rebuild it after UI changes:** `npm run guide` = fresh screenshots (`e2e/guide.spec.js`, skipped
unless `GUIDE=1`, on the emulators with the seed data — never production) + `docs/guide/guide.html`
rendered by `docs/guide/build-pdf.cjs`. Keep its text short; a red box marks the thing to tap.

## Website usage — first-party, counted only while in use

`usage/{uid}_{YYYY-MM-DD}` (Tashkent date) is incremented by `useUsageTracking`:
time counts only with the tab visible and touched in the last 2 minutes. Members
can write only their own day (rules pin the id to uid + date and bound the shape);
only admins read. Don't swap in Google Analytics — it can't tell members or
departments apart, is blocked by ad blockers, and would put tracking cookies on
students.

## Content-Security-Policy — enforced (since 2026-12-09)

`firebase.json` sends one enforced `Content-Security-Policy` (report-only from 2026-10-07 until
then). Anything it doesn't list is **blocked** for members, and still reported to the Sentry
project's security endpoint (`report-uri` / `report-to`, Sentry → Issues, type "CSP"). The origins
come from what the app loads (fonts, reCAPTCHA, `telegram.org` for the Mini App script on `/tg`)
and what the Firebase SDKs call (Firestore, Auth, App Check, Storage, FCM registration /
installations, the `us-central1` Functions host, Sentry); `frame-ancestors 'self'
https://web.telegram.org` (the Mini App in Telegram Web) replaced `X-Frame-Options: DENY`.
- **A new origin must be added to the policy first**, or it breaks in production. `e2e/csp.spec.js`
  runs sign-in, registration, `/tg` and every page (admin and member, a chat photo) under the
  enforced policy and fails on any block — add new pages / flows there. It adds only the emulators'
  origins and Vite's own dev scripts. What it can't exercise (production only): reCAPTCHA / App
  Check, Google sign-in's popup and frame, FCM, Sentry — check Sentry's CSP issues after changing those.
- `index.html`'s inline theme script is allowed by hash — `src/securityHeaders.test.js` fails
  (printing the new hash) if the script changes without the policy. No `'unsafe-eval'`, no
  `'unsafe-inline'` scripts (inline *styles* are allowed: React's `style={…}`).
- To roll back fast: rename the header to `Content-Security-Policy-Report-Only` and add a separate
  enforced `Content-Security-Policy: frame-ancestors 'self' https://web.telegram.org`.

## Deploy

- **CI deploys everything from `main`** (since 2026-10-31; verified end to end by a manual run — rules + all 18 functions): hosting on every push,
  `firestore.rules` when it changed, Cloud Functions when anything under
  `functions/` changed, `storage.rules` when it changed (last; until Storage is switched on in
  the console the step only warns). "Changed" means since the **last push that deployed** (the
  newest successful CI run on `main`, looked up with the run's token), not since the previous
  push — that one may have been cancelled or failed, and its functions would never deploy.
  **Saving Actions minutes (since 2026-12-14):** pushes that touch only `**.md`, `docs/**` or
  `.claude/**` don't run CI at all; a newer push cancels the older run's build / rules / e2e
  jobs (job-level `concurrency`, so a deploy already running is never cancelled); e2e has 30
  minutes (a slow runner once took 18.6 and the old 20-minute limit threw away a passing run). A manual run (Actions → CI → Run workflow, tick
  *deploy_backend*) deploys rules + functions regardless. Functions need the
  `FUNCTIONS_ENV` secret (the contents of `functions/.env`: `MAIL_USER`, `MAIL_FROM`,
  `OWNER_UIDS`);
  the step **refuses** to deploy without it, because functions deployed without those
  break approval emails. The CI key (`firebase-adminsdk-fbsvc`) was granted the extra
  roles this needs (rules admin, functions admin, service-account user, Cloud Run admin,
  Cloud Scheduler admin, Secret Manager admin, extensions viewer, service-usage admin,
  Artifact Registry reader). Deploys never pass `--force`: if a function would be
  deleted, the run fails and a human decides. The `FIREBASE_SERVICE_ACCOUNT` secret isn't
  byte-clean JSON (raw it fails to parse; the hosting action's `getInput()` trims it), so the
  credentials step strips BOM/whitespace (and accepts base64) before writing the key file —
  don't "simplify" it back to `printf "$SA" > file`. Manual deploys still work as a
  fallback — always with `--project su-dashboard-e7250`.
- **Don't misread the deploy job.** It has two mutually-exclusive steps: `Deploy to
  Firebase Hosting` and a `Service account not configured` warning that runs *only when
  the secret is missing*. Seeing that name in a log tail does **not** mean the deploy
  skipped — in `gh run watch`/`--log`, `✓` = ran, `-` = skipped. Check conclusions:
  ```bash
  gh api repos/stephchefcu/SUdashboard/actions/runs/<id>/jobs \
    --jq '.jobs[]|select(.name=="deploy")|[.steps[]|{name,conclusion}]'
  ```
- **Deploy rules only after CI's rules tests pass** — the deploy job `needs` the rules
  job, so CI already enforces this; for a manual deploy, compile-check first:
  `npx firebase-tools deploy --only firestore:rules --dry-run`
- **Split full-stack deploys** — a combined `hosting,firestore:rules,functions` once
  aborted on a transient Secret Manager error. Do `--only "hosting,firestore:rules"`
  then `--only functions`.
- Deploying is outward-facing and reaches production — confirm with the user first.

## Testing

```bash
npm test            # unit (helpers, orgChart, permissions, functions guards/scheduling)
npm run test:rules  # Firestore rules — needs JDK 21+, usually CI-only
npm run test:e2e    # browser tests (Playwright) against the emulators — JDK 21+
```

**Browser tests (`e2e/`, since 2026-11-13).** The real app in Chromium against the
Auth + Firestore + Functions emulators of the `demo-su-e2e` project (`firebase.e2e.json`),
so the real rules and the real Cloud Functions run, with no credentials. 156 tests (+ 4 guide
screenshots, skipped by default): the dashboard (notices, Needs you, one-tap actions, quick add, `?open=` links, phone tab bar), every
form, highlights / anniversaries / profile stats / approval switches / data health, Undo, remembered
views, engagement, repeating meetings, owner-only admins, department heads and their Telegram
groups, requests, private meetings, suggestions and their answers, links between things, the Telegram linking guard and the two-way bot (callable + webhook over HTTP, in each member's language), the enforced Content-Security-Policy on every page (`csp.spec.js`), and every page in light + dark plus "nothing
scrolls sideways at 390px", with an **axe** accessibility scan (`@axe-core/playwright`,
WCAG 2.1 A/AA, serious + critical only) on every page in both themes and on sign-in /
registration. CI runs them in the `e2e` job and **deploy needs it**.
- The app talks to the emulators only when built with `VITE_USE_EMULATORS=1`
  (`src/firebase/config.js`); `playwright.config.js` sets that plus demo `VITE_` values
  for its own Vite server, overriding CI's real ones. Production builds compile it away.
- `e2e/emulator-env.mjs` writes **dummy** functions secrets (`functions/.secret.local`,
  `functions/.env.demo-su-e2e` with `OWNER_UIDS=boss`, both gitignored) and refuses to overwrite a real
  `.secret.local` — never point these tests at real secrets (the functions would mail
  and message real people). Outbound calls to Telegram just fail in the logs; that's fine.
- Each spec file resets both emulators and seeds `seedStandard()` (`e2e/helpers.js`) in
  `beforeAll`; dates are relative to today (Tashkent), so the tests hold on any day.
  Tests in a file run in order (serial) and may build on each other.
- Never wait for `networkidle` — the Firestore listeners keep a connection open. Wait
  for an element. Phone tests use `PHONE` from helpers (iPhone 13 minus its browser type).
- Failure screenshots land in `test-results/` (uploaded as the `e2e-results` artifact in CI).

`npm run test:rules` fails locally on this machine (JDK < 21); CI runs it and the
deploy job depends on it, so a rules regression blocks the release. Claude Code
cloud sessions ship JDK 21, so the suite runs there — run it before pushing a
rules change rather than waiting on CI. (The emulator's `firebase-debug.log` /
`firestore-debug.log` are gitignored.)

`npm test` also covers the pure Cloud Functions helpers (`functions/guards.js`,
`functions/scheduling.js`). Testing a callable end-to-end needs the Auth +
Functions emulators, which `firebase.json` doesn't configure; and in the
Functions emulator `admin.firestore.FieldValue` is `undefined` (its admin-SDK
proxy binds `admin.firestore`, dropping static props) — an emulator artifact,
not a production bug.

## Project rules

- **Production:** https://su-dashboard-e7250.web.app
- **Extract data from the database**, not hardcoded lists — users, profiles, and
  dropdown options (branch, city, department) come from `members` / `departments` /
  `settings`, never from a local default array, unless explicitly asked otherwise.
- Commit and push straight to `main` (no feature-branch PRs).

## Admin scripts run against PRODUCTION

Most of `scripts/` plus `cleanDb.js` / `cleanupStaleFields.js` use the **Admin SDK, which
bypasses every security rule**, against the live project. There is no staging project.
They don't all authenticate the same way, so check before you run one:

| Script | Auth | Bypasses rules? |
|---|---|---|
| `backfillDirectory`, `enableEmailAuth`, `makeAdmin`, `seedAdmin`, `cleanDb.js`, `cleanupStaleFields.js` | `serviceAccountKey.json` | ✅ yes |
| `bootstrap_admin`, `migrate_users` | ADC (`GOOGLE_APPLICATION_CREDENTIALS` / `admin.initializeApp()` with no args) | ✅ yes |
| `activityReport` | `serviceAccountKey.json` | ✅ yes — but **read-only** (prints names/departments, last active, Telegram linked; same summary as the admin-only `memberActivity` callable behind Analytics → Member activity, via `functions/activity.js`) |
| `testAuthFlow` | **client** SDK, reads `.env` | ❌ no — subject to rules, like a browser |
| `check-theme-colors.mjs` | none — it's the lint guard | ❌ n/a |

**Service-account keys (2026-10-31):** `firebase-adminsdk-fbsvc` has exactly **one** key,
`460710a735…`, and it is the CI deploy key (the `FIREBASE_SERVICE_ACCOUNT` GitHub secret —
confirmed via the service account's *Metrics → Authentication traffic per key*). The two
others (`770d8ba572…`, the old `serviceAccountKey.json`, and `a699372f…`) were deleted and no
key files are kept on the Mac. So the `serviceAccountKey.json` scripts above have no key: to
run one, create a fresh key, use it, then delete it. **Never delete `460710a735…`** — hosting
auto-deploys would stop.

So:

- **Anything destructive must be interlocked.** `cleanDb.js` requires
  `--yes-delete-everything`; `cleanupStaleFields.js` is dry-run unless `--apply`.
- **`scripts/resetAuthData.js` was deleted (2026-07-16)** — it deleted *every* Firebase
  Auth user and wiped `members`/`applications`/`directory` with no flag, no prompt and
  no argument, and its migration purpose was long over. **Do not reintroduce a bulk
  reset script.** To clean up a test account, remove it from the Firebase console.
- Don't add a destructive script to the `.claude/settings.local.json` allowlist —
  that pre-approves it and removes the last human checkpoint.

## npm advisories in `functions/` — assessed, accepted

`npm audit` reports ~9 moderate advisories, all one issue: `uuid` <11.1.1 (bounds check
in v3/v5/v6 when `buf` is passed). It arrives transitively via
`firebase-admin` → Google's client libs (`gaxios`, `google-gax`, `teeny-request`) →
`uuid@9.0.1`. **Not reachable** — nothing here imports uuid, and Google's libs use `v4`.
`functions/` is on `firebase-admin@13.10`, and even `@14` (the root devDependency) still
pulls `uuid@9`. Leave it; re-check when Google bumps uuid.

2026-12-21: in-range `npx npm@11 update protobufjs semver` in `functions/` (7.6.5 → 7.6.6 via
`firebase-admin` / `google-gax`; 7.8.5 → 7.8.6 via `jsonwebtoken`); gaxios stayed at 6.7.1.

2026-12-07: in-range `npx npm@11 update` of `websocket-driver` 0.7.5 → 0.8.3 in `functions/`
(via `firebase-admin` → `@firebase/database` → `faye-websocket`; the Realtime Database client,
unused here) and `fast-xml-parser` → 5.12.1 at the root (via `@google-cloud/storage`).

2026-11-11: in-range `npm audit fix` (npm 11) in both folders, then `npx npm@11 update
gaxios` in `functions/` because the fix again tried 6.7.1 → 6.3.0. The root still reports
`@grpc/grpc-js` <1.13.6 under `firebase` → `@firebase/firestore` (pinned there, the only
fix offered is a downgrade to firebase 9): that's the SDK's Node-only gRPC transport —
the browser bundle uses WebChannel — so it isn't reachable from the app. Re-check when
Firebase bumps it.

Everything else was cleared on 2026-10-07: `nodemailer` 9 → 10.0.13 (10's only breaking
change is Node ≥ 20; pick ≥ 10.0.11, which restored the CommonJS entry `index.js`
`require`s), plus in-range patch bumps of `proxy-addr`, `qs`, `body-parser`, `express`,
`@fastify/busboy`, `@grpc/grpc-js` and `fast-xml-parser`. Two traps when redoing this:
- **Don't accept `npm audit fix` downgrading `gaxios`** (it tried 6.7.1 → 6.3.0 to dodge
  uuid, and uuid stayed anyway). Follow with `npx npm@11 update gaxios`.
- **Edit lockfiles with npm 11** (`npx npm@11 …`). Older npm (10.x) silently strips the
  `libc` fields from the root lockfile's native optional packages.

## Design system — building blocks, tones, icons

- **Building blocks** live in `src/components/ui.jsx` (`Card`, `SectionTitle`, `StatTile`,
  `Avatar`, `Badge`, `Collapsible`) with their styles in `index.css` under "UI BUILDING
  BLOCKS" (`.ui-card`, `.ui-row`, `.ui-stat`, …). New screens use these instead of
  hand-rolled inline cards; the older card classes (`.widget`, `.glass-panel`, `.project-card`,
  …) share the same `--radius-card`. Also `CardHeader` (icon chip + title + subtitle,
  Settings), `.ui-list-item` (editable list rows) and `.form-label` (labels outside
  `.form-group`). The old `--color-urgent` / `--color-done` … names are aliases of the tones.
- **Headings by role, not by hand-set size**: page → `PageHeader` (`.page-title`); card /
  section → `SectionTitle` or `.ui-section-title` (`.is-lg` for a page's main sections, e.g.
  Tasks / Events on a project); the title inside a detail dialog or a big card →
  `.ui-detail-title`; a list item's or small card's name → `.ui-item-title`. Removable tags are
  `.ui-tag`, small round actions `.ui-pill-btn`. Only the sign-in hero, the profile banner and
  the crash screen (`ErrorBoundary`, which can't rely on the app's styles) size by hand.
- **Forms** use `FormSection` / `Field` / `FieldRow` / `MemberPicker` (ui.jsx) inside the
  shared `Modal` (`size="lg"` for long forms, `subtitle` for the one-line note; on phones it
  is a bottom sheet with the form's `.ui-form-actions` pinned). Sections run in the order
  people fill them in; `Field required` marks only what the save really requires.
  `MemberPicker` is the one people picker (projects, events, meetings) — don't fork it.
  The profile page is split into `src/components/profile/`; its edit form uses these same
  pieces (`profileUi.jsx` keeps only the read-only info-card blocks).
  Optional parts go behind `MoreDetails` (closed on a new item, open when editing): the event
  form and the meeting form (what and when → who → More details: agenda, repeats, place).
  A small label over a read-only value (detail dialogs, profile cards) is `.ui-field-label`.
- **Settings saves as you go** — every switch, list row and department change writes at once
  and toasts; there is no "Save changes" button. List rows' remove buttons are
  `card-action-btn hover-danger` with an `aria-label`; an empty list is `.ui-empty`.
  Since 2026-12-11 it's in tabs (`?tab=organisation|workflow|admins|telegram|term`, remembered as
  `su-view:settings:tab`): link to a card with its tab. Its lists (cities, campuses, departments,
  event types) all use `NameList` (`src/components/settings/`) and `src/utils/settingsLists.js`
  (pure, unit-tested): a name already there in other capitals is refused; a **rename moves what
  uses it** (members' city / branch / department, archived ones too, and pending applications'
  department; events' category); removing one that's in use **asks first** (a department asks where
  its members go and names its head / Telegram group), and every removal has **Undo** (the
  department comes back with its id and head, moved members go back). Cities / campuses show the
  saved list only — exactly what the sign-up form offers, nothing guessed from profiles. Event
  types load history (`useHistory`) so a rename reaches old events too. Team's "Manage
  departments" opens Settings → Organisation — there is one department editor, not two.
  `saveItem` / `deleteItem` / `batchUpdateItems` resolve `false` when the write failed (the error
  toast is already shown), so say "saved" only on `true`. Every row shows its usage ("3 members",
  "Not used"; event types once history is in). Above the tabs, **To set up**
  (`src/utils/settingsChecklist.js`, pure, unit-tested) lists what's missing — empty sign-up lists,
  a department with people but no head, a head who left or isn't on Telegram, a headed department
  with no Telegram group (from `tgGroupInfo`, read once), the SU group not linked — each with Open
  (its tab, its card scrolled to and flashed), and each tab's badge counts its items. Only data the
  app has: no callable, so "no owner configured" stays on the Admins card. `e2e/settings.spec.js`.
- **List pages share one pattern** (Team, Projects, Events, Meetings, Applications,
  Suggestions): a `Toolbar` (ui.jsx) with a `Segmented` "All … | My …" first — All first
  and the default — then `FilterSelect` dropdowns (only when they can change something,
  e.g. branches when there is more than one), then a `SearchBox` on the right. No filter
  chips, no boxed filter bars. Finished / archived / decided items are never a tab or a
  filter: they sit behind one `PastLink` ("See past events (n)") under the list, and while
  they're shown a `BackToList` takes the Segmented's place.
- **Tabs vs switches:** underlined `Tabs` for the sections of one place (Projects | Events,
  Members | Applications via `SectionTabs`; Tasks / Events / Chat / Resources on a project);
  the pill `Segmented` for views or filters of one list (All | Mine, Grid / Org chart).
- **Detail pages start with a `Breadcrumb`** ("Projects & events › Freshers Week", "Team ›
  IT department", a profile's entry point › name) — no "← Back to …" buttons.
- **Events and meetings use `ItemCard`** (`src/components/ItemCard.jsx`, via `EventCard`
  and the Meetings page): status-tone stripe, tags + status badge, title, icon meta lines,
  people as an avatar stack, and a footer with the main action (pill button) left and edit /
  delete icons right; Approve / Deny take the action's place on a proposal. Project cards
  put Join / Approve / Deny on the same footer and use the same due-date line and people row.
  Both pages group by day (`groupMeetingsByDay`). **Approve is always the solid accent
  (`ui-pill-btn is-primary`, `btn-primary` in a dialog) and Deny / Reject a neutral
  `ui-pill-btn` / `btn-secondary`** — cards, the Applications table and dialogs alike.
- **Corners and buttons by token / class, not by hand:** inline `borderRadius` uses the
  radius tokens (`--radius-xs` 4 · `-sm` 6 · `-md` 10 · `-card` 14 · `-lg` 16 · `-xl` 20 ·
  `-full`; `npm run lint` fails on a raw `px` value). Buttons take a class: `btn-primary`,
  `btn-secondary`, `btn-danger`, `ui-pill-btn` (+ `is-primary` / `is-success` / `is-danger`),
  `card-action-btn`, `ui-link`, `modal-close`; on the profile banner `ui-hero-btn`
  (`is-light`, `is-telegram`, `is-on`); the sidebar footer `sidebar-foot-btn`. Only the
  sign-in page and the crash screen style their own.
- **One "primary" card per page** (`<Card variant="primary">` — the dashboard's *Needs you*);
  supporting content is `variant="quiet"`, and background reading goes in a `Collapsible`
  (open/closed is remembered in `localStorage` — a UI preference, not PII).
- **Status colours are the semantic tones only**: `--success`, `--warning`, `--danger`,
  `--info`, `--neutral` (+ `-bg`, `-border`, `-solid` — the solid ones take white text in
  both themes). `src/utils/tones.js` maps every status / priority to a tone; use
  `<Badge status=…>` or `toneStyle()`. `npm run lint` fails on raw status hexes in inline
  styles (`scripts/check-theme-colors.mjs`); categorical colours (event categories,
  calendar types) are data and carry a `theme-allow` comment.
- **Text contrast is tested** (axe in `e2e/layout.spec.js`, WCAG AA 4.5:1, both themes).
  The accent as *text* (links, active tabs, accent badges) is `--accent-text`, never
  `--accent-start` / `-mid` — the brand red is unreadable on dark navy. `--text-muted` is
  the lightest grey allowed for text; white text sits on `-solid` tones and
  `--telegram-solid`. A `Field` with one input / select / textarea child is labelled
  automatically (`useId`); give any other control an `aria-label`. Don't put an
  `aria-label` on something whose visible text already names it (axe: the name must
  contain the visible text), and don't make a card `role="button"` when it holds other
  buttons — make its title the button (`TeamCard`).
- **Short names:** "Shahnoza decides", "Good morning, Shahnoza" use `givenName()`
  (`src/utils/names.js`, twin `functions/names.js`, a test keeps them identical) — never the
  first word of `name`: names are written both ways round ("Anvarova Shahnoza"), so the first
  word is often the surname.
- **Sentence case for every label** (since 2026-12-07): buttons, titles, field labels, tabs,
  menu items — "Add project", "Save changes", "Email address", "Projects & events". Only names
  stay capitalised (Telegram, Google, the SU). The UK spelling "organiser" throughout.
- **Project progress follows its tasks everywhere**: `saveTask` / `deleteTask` (DataContext)
  recompute it (`progressFromTasks`, `src/utils/projectProgress.js`, the bot's twin is in
  `functions/telegramActions.js`) unless `progressManual`, so a dashboard "Done" moves the
  number on every screen, not only after someone opens the project page. The card's status
  switch changes only the status ("Done" = 100%) — never a guessed number — and the nightly
  `finishPastEvents` heals open projects whose stored number drifted (`progressToHeal`,
  `functions/scheduling.js`).
- **Line icons (`react-icons/lu`) for the interface; emoji only for celebrations and
  thanks** (🎂 🎉 🙏 in content and toasts). People in lists get an `<Avatar>`.
- **80% on computers, true size on phones.** `--app-zoom` is 0.8 — the owner's choice (on
  2026-12-07 it briefly went to 1, then 0.9, and back to 0.8 the same day; don't change it
  without asking). The 768px breakpoint resets it to 1. Full-height surfaces use `--app-fill-height` (100vh / zoom); both are in
  `index.css`, so the scale is set in one place.
- **Phones**: check new pages at 390px — nothing may scroll sideways. `PageHeader` stacks its
  actions under the title below 768px. A wide row either
  wraps or scrolls inside itself (`.view-toggle`, `.task-board`). Avoid inline
  `gridTemplateColumns: '1fr 1fr …'` for things that must stay in columns on phones: the
  mobile stylesheet collapses that exact pattern to one column (use `repeat(n, minmax(0, 1fr))`).

## Gotchas

- **Every app page starts with `<PageHeader title subtitle actions />`**
  (`src/components/PageHeader.jsx`), and its main action is a `className="btn-primary"`
  button in `actions`. Don't wrap a page in its own padding / centred `maxWidth` —
  the main layout already pads it, and the extra wrapper is what made Meetings and
  Settings sit off-axis. Page titles match their sidebar labels.
- **Saves are field-level patches, not whole-document writes** (`saveItem` +
  `src/utils/savePatch.js`). Every edit form must pass the copy it opened with:
  `saveX(item, { base: editingItem })` — then only fields the user changed are
  written, and a field removed from that base is deleted. Without `base`, the live
  item is the base (fine for `{ ...live, status }` quick actions) and omitting a
  field does **not** delete it — set it to `undefined` explicitly (see
  `saveProject`'s `completedAt`). A whole-doc write from a stale form copy used to
  revert anything changed meanwhile, e.g. a manager's approval undone by the
  proposer's title edit (pinned in `test/savePatch.rules.test.js`).
- **No offline mode (removed 2026-12-07).** Without `VITE_FIREBASE_API_KEY` the app shows
  a setup screen. To try things locally, `npm run dev:emu` (`scripts/dev-emu.mjs`) runs
  the e2e emulators with `seedStandard()` data and Vite on :5173 — the real rules and
  functions, dummy secrets, accounts `boss@x.com` (admin + owner), `b@x.com`, `c@x.com`,
  password `pass1234`. The old `localStorage` mode skipped the rules and the
  revocation chain, so it hid exactly the bugs that mattered.
- **Dialogs and overlays render into `<body>`** (`createPortal`: `Modal`, the confirm / prompt
  dialog and toasts in `NotificationContext`, the chat's photo viewer and long-press sheet). Drawn inside the page, an ancestor with its own stacking layer
  (the profile banner) trapped the backdrop under the side menu, which stayed sharp and
  clickable. A new full-screen overlay portals too (`e2e/requests.spec.js` checks the menu is covered).
  "Are you sure?" opens from inside dialogs, so it is `.modal-overlay.is-confirm` (z-index above them).
- **Pages load with `lazyPage`, not `React.lazy`** (`src/utils/chunkReload.js`, since 2026-12-08).
  Each deploy replaces the hashed page files, so a tab still open on the old version failed on its
  next page change ("TypeError: Importing a module script failed." in Sentry, the crash screen for
  the member). Now that failure — and Vite's `vite:preloadError` (`main.jsx`), and the same error
  reaching `ErrorBoundary` — reloads the tab once into the new version; a second failure within
  30 s goes through as a real error (no loop). `e2e/new-version.spec.js`.
- **Forms are `noValidate`** (registration, profile edit, meetings): the page's own
  check shows each message next to its field (`<Field error>`) and focuses the first
  one; the browser's bubbles used to pop up on a field scrolled out of view.
- **Legacy data tolerance:** `assignedMembers` / `createdBy` may hold a name, username or
  email instead of a member id (see `src/utils/permissions.js`). Rules can only match
  uid/email, so a member assigned purely *by name* has UI access but not rules access.
