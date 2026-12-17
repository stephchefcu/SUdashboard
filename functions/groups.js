// Department Telegram groups — the pure decisions (unit-tested in groups.test.js).
// The I/O lives in deptGroups.js.
//
// Flow: someone adds the bot to a group → it posts a welcome with ⚙️ Set up →
// a department HEAD (departments.headId, set by admins) or an admin taps it →
// the setup menu arrives in their private chat with the bot: which department,
// what to post, language, quiet at night → ✔️ Done, and the group is live.
// A press carries no authority: every one is re-checked here against the
// presser's own linked member (setupDenial), like every other bot button.

const { givenName } = require("./names");
const { t, LANGS, LANG_NAME, fmtDate } = require("./i18n");
const { isLiveItem } = require("./scheduling");

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const CHAT_RE = /^-?\d{1,20}$/;
const esc = (v) => String(v == null ? "" : v).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const clip = (s, n) => {
  const x = String(s || "").replace(/\s+/g, " ").trim();
  return x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x;
};
const lc = (s) => String(s == null ? "" : s).trim().toLowerCase();
const first = (name) => givenName(name, "—");

/** What a department group can get. Missing in `posts` = on. */
const POSTS = [
  { key: "events", label: "New events" },
  { key: "eventday", label: "Event-day reminder" },
  { key: "projects", label: "New projects" },
  { key: "meetings", label: "Department meetings" },
  { key: "announcements", label: "Admin notices" },
  { key: "morning", label: "Morning summary at 8:00", off: true },
  { key: "digest", label: "Weekly digest on Monday" },
  { key: "deadlines", label: "Deadlines on Thursday" },
  { key: "wins", label: "Friday wins" },
  { key: "celebrations", label: "Birthdays" },
];
const POST_KEYS = new Set(POSTS.map((p) => p.key));
// Off unless a head switches it on (the daily summary was the noisiest post;
// members get their own morning brief privately). Everything else: missing = on.
const OFF_BY_DEFAULT = new Set(POSTS.filter((p) => p.off).map((p) => p.key));

/** Is `key` switched on in this group's settings? A stored true/false wins; missing = the default. */
function postOn(group, key) {
  const v = group && group.posts ? group.posts[key] : undefined;
  return typeof v === "boolean" ? v : !OFF_BY_DEFAULT.has(key);
}

/** Is this group set up for a department, with `key` switched on? */
function wantsPost(group, key) {
  return !!group && group.status === "active" && group.kind !== "su" && !!group.deptId && postOn(group, key);
}

/** On Mondays the weekly digest (also 08:00) covers today, so a group with it on gets no morning summary. */
const morningSkipped = (group, day) => new Date(`${day}T00:00:00Z`).getUTCDay() === 1 && wantsPost(group, "digest");

/* ---------- Callback data: w:<op>:<chatId>[:<arg>] (≤ 64 bytes) ---------- */

const OPS = { s: "start", d: "dept", p: "post", l: "lang", q: "quiet", k: "done", c: "change", u: "unlink" };
const CODE = Object.fromEntries(Object.entries(OPS).map(([k, v]) => [v, k]));
const cb = (op, chatId, arg) => `w:${CODE[op]}:${chatId}${arg ? `:${arg}` : ""}`;

function parseGroupCallback(data) {
  const m = /^w:([a-z]):(-?\d{1,20})(?::([A-Za-z0-9_-]{1,40}))?$/.exec(String(data || ""));
  if (!m || !OPS[m[1]]) return null;
  const op = OPS[m[1]];
  const arg = m[3] || null;
  if (op === "dept" && !arg) return null;
  if (op === "post" && !POST_KEYS.has(arg)) return null;
  if (op === "lang" && !LANGS.includes(arg)) return null;
  if (!["dept", "post", "lang"].includes(op) && arg) return null;
  return { action: "group", op, chatId: m[2], arg };
}

/* ---------- Who may set a group up ---------- */

const isHeadOf = (dept, member) => !!dept && !!dept.headId && !!member
  && [member.id, member.uid].filter(Boolean).map(String).includes(String(dept.headId));

const headedDepartments = (departments, member) => (departments || []).filter((d) => isHeadOf(d, member));

/**
 * Why `member` may not do this to the group (null = allowed). Admins (by
 * claim) may do anything. A head may set up a new group, and change only a
 * group of a department they head, and only to a department they head.
 * `deptId`: the department being chosen ("su" = the main SU group, admins only).
 */
function setupDenial({ isAdmin, member, group, departments, deptId = null }) {
  if (!member) return "not-linked";
  if (isAdmin) return null;
  if (deptId === "su") return "admin-only";
  const byId = (id) => (departments || []).find((d) => d && d.id === id);
  if (group && group.deptId && !isHeadOf(byId(group.deptId), member)) return "not-head";
  if (deptId && !isHeadOf(byId(deptId), member)) return "not-head";
  if (!headedDepartments(departments, member).length) return "not-head";
  return null;
}

const DENIAL_REPLY = {
  "not-linked": "Connect your Telegram in the dashboard first (your profile → Connect Telegram).",
  "not-head": "Only the department's head or an admin can set me up here. Admins choose heads in Settings → Departments.",
  "admin-only": "Only an admin can make this the main Student Union group.",
};

/**
 * The change a press makes (null = nothing to write). `group` is the stored
 * doc; departments are needed to name the chosen one.
 */
function applyGroupOp(group, { op, arg }, departments) {
  const g = group || {};
  if (op === "dept") {
    if (arg === "su") return { kind: "su", deptId: null, department: null, status: "active" };
    const d = (departments || []).find((x) => x && x.id === arg);
    return d ? { kind: "dept", deptId: d.id, department: d.name || d.id } : null;
  }
  if (op === "post") return { posts: { ...(g.posts || {}), [arg]: !postOn(g, arg) } };
  if (op === "lang") return { lang: arg };
  if (op === "quiet") return { quiet: !(g.quiet === true) };
  if (op === "done") return g.deptId || g.kind === "su" ? { status: "active" } : null;
  return null;
}

/* ---------- Texts and keyboards ---------- */

function welcomeText() {
  return [
    "👋 <b>Hi! I'm the Student Union dashboard bot.</b>",
    "",
    "A department head (or an admin) can set me up for this group — tap the button below.",
    "Then I'll post the department's news here: new events and projects, meetings, a weekly digest and Friday wins — in the language you choose.",
    "",
    "I don't read the chat. Commands: /today · /tasks · /week — and reply to any message with /task to make it a task.",
    "",
    "<i>A region's community group? Don't set me up here — connect it from the dashboard instead: Your department → the region → Connect group. Then I only count, and post nothing.</i>",
  ].join("\n");
}
const welcomeKeyboard = (chatId) => ({ inline_keyboard: [[{ text: "⚙️ Set up", callback_data: cb("start", chatId) }]] });

const postList = (group, lang) => POSTS.filter((p) => postOn(group, p.key)).map((p) => t(lang, `gp.${p.key}`));

/** The setup menu in the head's private chat. `step: "dept"` shows the department picker. */
function setupMenu(group, departments, { isAdmin, member, step = null } = {}) {
  const chatId = group.chatId;
  const title = esc(clip(group.title || "this group", 60));
  const pickDept = step === "dept" || (!group.deptId && group.kind !== "su");
  if (pickDept) {
    const choices = isAdmin ? (departments || []).filter((d) => d && d.id && d.name) : headedDepartments(departments, member);
    const rows = choices.slice(0, 20).map((d) => [{ text: d.name, callback_data: cb("dept", chatId, d.id) }]);
    if (isAdmin) rows.push([{ text: "🏛 Whole Student Union (main group)", callback_data: cb("dept", chatId, "su") }]);
    return {
      text: `⚙️ Setting up <b>${title}</b>\n\nWhich department is this group for?`,
      markup: { inline_keyboard: rows },
    };
  }
  if (group.kind === "su") {
    return {
      text: `🏛 <b>${title}</b> is the main Student Union group. Admins choose what's posted there in the dashboard → Settings → Telegram group.`,
      markup: { inline_keyboard: [[{ text: "🔁 Change", callback_data: cb("change", chatId) }, { text: "🔕 Unlink", callback_data: cb("unlink", chatId) }]] },
    };
  }
  const on = (k) => postOn(group, k);
  const lang = LANGS.includes(group.lang) ? group.lang : "en";
  const rows = POSTS.map((p) => [{ text: `${on(p.key) ? "✅" : "⬜️"} ${p.label}`, callback_data: cb("post", chatId, p.key) }]);
  rows.push(LANGS.map((l) => ({ text: `${l === lang ? "● " : ""}${LANG_NAME[l]}`, callback_data: cb("lang", chatId, l) })));
  rows.push([{ text: group.quiet ? "🌙 Quiet 22:00–08:00: on" : "🔔 Quiet 22:00–08:00: off", callback_data: cb("quiet", chatId) }]);
  rows.push([{ text: "🔁 Department", callback_data: cb("change", chatId) }, { text: "🔕 Unlink", callback_data: cb("unlink", chatId) }]);
  rows.push([{ text: group.status === "active" ? "✔️ Done" : "✔️ Save and start", callback_data: cb("done", chatId) }]);
  return {
    text: [
      `⚙️ <b>${title}</b> — ${esc(group.department || "")} department`,
      "",
      "What should I post there? Tap to switch on or off.",
      group.status === "active" ? "" : "Nothing is posted until you tap <b>Save and start</b>.",
    ].filter((x, i) => x || i < 2).join("\n"),
    markup: { inline_keyboard: rows },
  };
}

/** The group's confirmation once it's set up. */
function doneText(group, setterName) {
  const lang = LANGS.includes(group.lang) ? group.lang : "en";
  const list = postList(group, lang);
  return t(lang, "g.done", { dept: esc(group.department || ""), name: esc(first(setterName)), list: list.length ? list.join(", ") : "—" });
}

/** What the dashboard sees (tgGroupInfo/{key}): no chat id. */
function infoOf(group) {
  return {
    title: clip(group.title || "", 120), kind: group.kind || "dept", status: group.status || "pending",
    deptId: group.deptId || null, department: group.department || null,
    posts: group.posts || {}, lang: group.lang || "en", quiet: group.quiet === true,
    setupByName: group.setupByName || null, updatedAt: group.updatedAt || null,
  };
}

/* ---------- A department's people and items ---------- */

const isArchived = (m) => lc(m && m.status) === "archived";

/** Ids (member id and uid) of a department's active members. */
function deptPeople(members, deptName) {
  const ids = new Set();
  (members || []).forEach((m) => {
    if (m && !isArchived(m) && m.department && m.department === deptName) [m.id, m.uid].filter(Boolean).forEach((x) => ids.add(String(x)));
  });
  return ids;
}

/**
 * What a group needs to tell the department's things from others': `ids` — its
 * active members' id, uid and (lower-case) email — and `keyOf`, any member's
 * identifier → one key per person, so someone listed once by uid and once by
 * email counts as one person.
 */
function deptRoster(members, deptName) {
  const ids = new Set();
  const keyOf = new Map();
  (members || []).forEach((m) => {
    if (!m) return;
    const keys = [m.id, m.uid].filter(Boolean).map(String);
    if (m.email) keys.push(lc(m.email));
    if (!keys.length) return;
    keys.forEach((k) => { if (!keyOf.has(k)) keyOf.set(k, keys[0]); });
    if (!isArchived(m) && m.department && m.department === deptName) keys.forEach((k) => ids.add(k));
  });
  return { ids, keyOf };
}
// A bare Set of ids (older callers, tests) is a roster where every identifier is its own person.
const asRoster = (r) => (r instanceof Set ? { ids: r, keyOf: new Map() } : r || { ids: new Set(), keyOf: new Map() });
const inRoster = (r, x) => r.ids.has(String(x)) || r.ids.has(lc(x));
const personKey = (r, x) => r.keyOf.get(String(x)) || r.keyOf.get(lc(x)) || lc(x);

const listOf = (v) => (Array.isArray(v) ? v : []);
const OWNER_FIELDS = ["organizer", "createdBy", "proposedBy", "author"];
const peopleOf = (item) => [...OWNER_FIELDS.map((f) => item[f]), ...listOf(item.assignedMembers), ...listOf(item.attendees)]
  .filter((x) => typeof x === "string" && x);

/** Is anyone on the item — its owner or anyone on it — in the department? (The /task picker's test.) */
const involvesDept = (item, roster) => { const r = asRoster(roster); return !!item && peopleOf(item).some((x) => inRoster(r, x)); };

/**
 * The item's people, each once: how many there are, how many are the
 * department's, and whether one of its owners (organiser, creator, proposer) is.
 */
function deptShare(item, roster) {
  const r = asRoster(roster);
  const people = new Map();
  let owner = false;
  const add = (x, isOwner) => {
    if (typeof x !== "string" || !x) return;
    const key = personKey(r, x);
    const ours = inRoster(r, x);
    people.set(key, people.get(key) || ours);
    if (isOwner && ours) owner = true;
  };
  OWNER_FIELDS.forEach((f) => add(item[f], true));
  [...listOf(item.assignedMembers), ...listOf(item.attendees)].forEach((x) => add(x, false));
  return { owner, inDept: [...people.values()].filter(Boolean).length, total: people.size };
}

/**
 * Is the item the department's news? One person from the department on it isn't
 * enough — that posted other departments' things to every group someone of theirs
 * was on.
 * - Meetings: at least half of the people are the department's (and at least two).
 *   Who organised it doesn't decide: a meeting is about who's in it.
 * - Projects, events: the department's person runs it (organiser / creator /
 *   proposer), or at least half of the people on it are the department's.
 */
function belongsToDept(col, item, roster) {
  if (!item) return false;
  const { owner, inDept, total } = deptShare(item, roster);
  if (!inDept) return false;
  if (col === "meetings") return inDept >= 2 && inDept * 2 >= total;
  return owner || inDept * 2 >= total;
}

/** A meeting is the department's news only with 3+ people — never a one-to-one. */
const isGroupMeeting = (m) => new Set([m.organizer, ...listOf(m.attendees)].filter(Boolean)).size >= 3;

/** Should this new item be posted to a group of this department? `roster`: deptRoster(). */
function postsTo(col, item, roster) {
  if (col === "notices") return !!item; // an admin notice is for everyone: every group that posts them
  if (!item || !isLiveItem(item)) return false;
  if (col === "meetings" && !isGroupMeeting(item)) return false;
  if (col === "announcements") { const r = asRoster(roster); return [item.author, item.createdBy, item.proposedBy].some((x) => x && inRoster(r, x)); }
  return belongsToDept(col, item, roster);
}

/* ---------- Summaries: /today, /week, /tasks, the morning post, the digest ---------- */

const nameOf = (members, id) => {
  const m = (members || []).find((x) => x && (x.id === id || x.uid === id));
  return m ? first(m.name) : null;
};

function taskLine(k, members, lang, today, nowMs) {
  const who = nameOf(members, k.assignedTo);
  const when = !k.dueDate ? "" : k.dueDate < today ? t(lang, "m.overdue") : k.dueDate === today ? t(lang, "m.today") : fmtDate(lang, k.dueDate, nowMs);
  return `• ${esc(clip(k.title, 70))}${who ? ` — ${esc(who)}` : ""}${when ? ` · ${when}` : ""}${k.projectTitle ? ` · ${esc(clip(k.projectTitle, 40))}` : ""}`;
}
const meetingLine = (m, lang, nowMs, withDate) => `• ${withDate && m.date ? `${fmtDate(lang, m.date, nowMs)} ` : ""}${m.startTime ? `${esc(m.startTime)} ` : ""}${esc(clip(m.title, 70))}${m.location ? ` · ${esc(clip(m.location, 40))}` : ""}`;
const eventLine = (e, lang, nowMs, withDate) => `• ${withDate && e.date ? `${fmtDate(lang, e.date, nowMs)} ` : ""}${e.time ? `${esc(e.time)} ` : ""}${esc(clip(e.title, 70))}${e.location ? ` · ${esc(clip(e.location, 40))}` : ""}`;

const byDate = (a, b) => String(a.dueDate || a.date || "9999").localeCompare(String(b.dueDate || b.date || "9999"))
  || String(a.startTime || a.time || "").localeCompare(String(b.startTime || b.time || ""));

/**
 * A department's summary. `range`: "today" (due today or overdue, on today),
 * "week" (due within 7 days or overdue, on in the next 7 days) or "tasks"
 * (every open task). data: { tasks: [{...task, projectTitle}], meetings, events }.
 * @returns {string|null} null when there's nothing (`onDemand` says so instead).
 */
function deptSummary({ group, members, data, range, today, weekEnd, siteUrl, nowMs = Date.now(), onDemand = false, skipEvents = false }) {
  const lang = LANGS.includes(group.lang) ? group.lang : "en";
  const dept = esc(group.department || "");
  const ids = deptPeople(members, group.department);
  const roster = deptRoster(members, group.department);
  const open = (k) => lc(k.status) !== "done";
  const until = range === "today" ? today : weekEnd;
  let tasks = (data.tasks || []).filter((k) => open(k) && k.assignedTo && ids.has(String(k.assignedTo)));
  if (range !== "tasks") tasks = tasks.filter((k) => k.dueDate && k.dueDate <= until);
  tasks = tasks.sort(byDate).slice(0, 15);
  const inRange = (d) => d && d >= today && d <= until;
  const meetings = range === "tasks" ? [] : (data.meetings || [])
    .filter((m) => isLiveItem(m) && inRange(m.date) && isGroupMeeting(m) && belongsToDept("meetings", m, roster)).sort(byDate).slice(0, 10);
  const events = range === "tasks" || skipEvents ? [] : (data.events || [])
    .filter((e) => isLiveItem(e) && inRange(e.date) && belongsToDept("events", e, roster)).sort(byDate).slice(0, 10);

  if (!tasks.length && !meetings.length && !events.length) {
    if (!onDemand) return null;
    return t(lang, range === "today" ? "g.nothingToday" : range === "week" ? "g.nothingWeek" : "g.noTasks", { dept });
  }
  const head = { today: "g.today", week: "g.week", tasks: "g.tasks" }[range];
  const lines = [t(lang, head, { dept })];
  const withDate = range !== "today";
  if (tasks.length) {
    lines.push("", range === "tasks" ? "" : t(lang, "g.dueSec"));
    tasks.forEach((k) => lines.push(taskLine(k, members, lang, today, nowMs)));
  }
  if (meetings.length) {
    lines.push("", t(lang, "m.meetings"));
    meetings.forEach((m) => lines.push(meetingLine(m, lang, nowMs, withDate)));
  }
  if (events.length) {
    lines.push("", t(lang, "m.events"));
    events.forEach((e) => lines.push(eventLine(e, lang, nowMs, withDate)));
  }
  lines.push("", `🔗 <b>Open in dashboard</b>\n${siteUrl}/app/departments/${encodeURIComponent(group.department || "")}`);
  return lines.filter((x, i, a) => !(x === "" && a[i + 1] === "")).join("\n");
}

/** 🎂 / 🙏 posts. */
const birthdayText = (group, member) => t(LANGS.includes(group.lang) ? group.lang : "en", "g.birthday", { name: esc(clip(member.name || "", 60)) });
function kudosGroupText(group, fromName, toName, message) {
  const lang = LANGS.includes(group.lang) ? group.lang : "en";
  const body = clip(message, 300);
  return t(lang, "g.kudos", { from: esc(clip(fromName || "", 60)), to: esc(clip(toName || "", 60)) }) + (body ? `\n“${esc(body)}”` : "");
}

/* ---------- 2. Event day: one post per event, the morning it happens ---------- */

/** Today's live events of the department, for their own "Today" post (with I'm going). */
function eventsToday(events, roster, today) {
  return (events || []).filter((e) => e && e.id && e.date === today && isLiveItem(e) && belongsToDept("events", e, roster))
    .sort(byDate).slice(0, 5);
}

/** "📅 Today: Autumn Gala · 18:00 · Room 204 · 12 going" — the link footer is added by the caller. */
function eventDayText(group, e) {
  const lang = LANGS.includes(group.lang) ? group.lang : "en";
  const where = [e.city, e.branch].filter(Boolean).join(" · ") || e.location || "";
  const going = Array.isArray(e.going) ? e.going.length : 0;
  return [
    t(lang, "g.eventDay", { title: esc(clip(e.title || "", 80)) }),
    [e.time ? `🕒 ${esc(e.time)}${e.endTime ? `–${esc(e.endTime)}` : ""}` : "", where ? `📍 ${esc(clip(where, 60))}` : ""].filter(Boolean).join("  "),
    going ? t(lang, "g.goingSoFar", { n: going }) : t(lang, "g.beFirst"),
  ].filter(Boolean).join("\n");
}

/* ---------- 3. /task — reply to a message in the group to make it a task ---------- */

const TASK_PICK_RE = /^v:([a-z0-9]{8,16}):([0-7]|x)$/;
/** v:<pendingId>:<0-7 | x> — a project choice (or cancel) on the /task picker. */
function parseTaskPick(data) {
  const m = TASK_PICK_RE.exec(String(data || ""));
  return m ? { action: "taskPick", id: m[1], pick: m[2] } : null;
}
const TASK_TTL_MS = 15 * 60e3;

/**
 * What /task makes: the title is what follows /task, else the first line of the
 * replied-to message; the details are that message. null = nothing to make.
 */
function taskFromCommand(args, replied) {
  const body = String((replied && (replied.text || replied.caption)) || "").trim();
  const title = clip(String(args || "").trim() || body.split("\n")[0], 120);
  if (!title) return null;
  return { title, details: body.length > title.length || args ? body.slice(0, 1000) : "" };
}

const memberKeys = (m) => [m && m.id, m && m.uid].filter(Boolean).map(String);
const isPartyOf = (project, m) => {
  const keys = memberKeys(m);
  return [project.createdBy, project.organizer, project.proposedBy, project.proposedTo, ...listOf(project.assignedMembers)]
    .some((x) => x != null && keys.includes(String(x)));
};
const OPEN_PROJECT = ["todo", "in-progress", "review"];

/**
 * The projects the task can go on: the department's open projects that the
 * sender may write tasks on (one of its people — the rules' isPartyTo — or an admin).
 */
function taskProjectChoices(projects, ids, member, isAdmin) {
  return (projects || [])
    .filter((p) => p && p.id && OPEN_PROJECT.includes(lc(p.status)) && involvesDept(p, ids) && (isAdmin || isPartyOf(p, member)))
    .sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")))
    .slice(0, 8);
}

function taskPickKeyboard(id, choices) {
  const rows = choices.map((p, i) => [{ text: clip(p.title || "Project", 40), callback_data: `v:${id}:${i}` }]);
  rows.push([{ text: "✖️ Cancel", callback_data: `v:${id}:x` }]);
  return { inline_keyboard: rows };
}

/**
 * A press on the picker. Only the person who sent /task may choose, while it's
 * fresh, and only a project they may still write tasks on.
 * @returns {{ ok: boolean, reply: string, project?: object }}
 */
function decideTaskPick({ pending, pick, member, isAdmin, project, nowMs = Date.now() }) {
  if (!pending) return { ok: false, reply: "That's gone — send /task again." };
  if (!memberKeys(member).includes(String(pending.by))) return { ok: false, reply: "Only the person who sent /task can choose." };
  if (pick === "x") return { ok: false, cancel: true, reply: "Cancelled" };
  if (nowMs - (pending.at || 0) > TASK_TTL_MS) return { ok: false, reply: "That took too long — send /task again." };
  if (!project || !OPEN_PROJECT.includes(lc(project.status))) return { ok: false, reply: "That project isn't open any more." };
  if (!isAdmin && !isPartyOf(project, member)) return { ok: false, reply: "You're not on that project any more." };
  return { ok: true, reply: "Added ✔️", project };
}

/** The task doc — the app's own shape (ProjectDetail's form), so it edits like any other. */
function newGroupTask({ id, title, details, assignee, dept, nowIso }) {
  const from = dept ? `From the ${dept} Telegram group.` : "From Telegram.";
  return {
    id, title, description: details ? `${details}\n\n${from}` : from,
    status: "todo", assignedTo: assignee || "", order: Date.parse(nowIso) || 0, createdAt: nowIso,
  };
}

function taskAddedText(group, { title, projectTitle, assigneeName }) {
  const lang = LANGS.includes(group && group.lang) ? group.lang : "en";
  return t(lang, "g.taskAdded", { title: esc(clip(title, 80)), project: esc(clip(projectTitle, 60)) })
    + (assigneeName ? `\n${t(lang, "g.taskFor", { name: esc(first(assigneeName)) })}` : "");
}

/** The assignee's private note about a task made with /task. */
function taskForYouText(lang, { title, projectTitle, byName, dept }) {
  const L = LANGS.includes(lang) ? lang : "en";
  return [
    t(L, "g.taskForYou", { title: esc(clip(title, 80)) }),
    t(L, "g.taskForYouFrom", { project: esc(clip(projectTitle, 60)), name: esc(first(byName)), dept: esc(dept || "") }),
  ].join("\n");
}

/* ---------- 5 & 6. Thursday deadlines, Friday wins ---------- */

/** Monday (YYYY-MM-DD) of the Tashkent week of `day`. */
function mondayOf(day) {
  const d = new Date(`${day}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * 864e5).toISOString().slice(0, 10);
}
const plusDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/**
 * Is it time for this weekly post? Thursday from 12:00 and Friday from 17:00,
 * Tashkent, until 21:00 — the hourly job checks, so a missed hour catches up.
 */
const WEEKLY_AT = { deadlines: { day: 4, from: 12 }, wins: { day: 5, from: 17 } };
function weeklyPostDue(kind, nowMs) {
  const w = WEEKLY_AT[kind];
  if (!w) return false;
  const local = new Date(nowMs + 5 * 3600e3);
  return local.getUTCDay() === w.day && local.getUTCHours() >= w.from && local.getUTCHours() < 21;
}

/**
 * Thursday: the department's tasks due next week (Monday–Sunday) and how many
 * are overdue — task names only, never who is behind (that goes to the head
 * privately, deadlineHeadNote). null when there's nothing to say.
 */
function deadlineHeadsUp({ group, members, tasks, today, siteUrl, nowMs = Date.now() }) {
  const lang = LANGS.includes(group.lang) ? group.lang : "en";
  const ids = deptPeople(members, group.department);
  const from = plusDays(mondayOf(today), 7);
  const to = plusDays(from, 6);
  const open = (tasks || []).filter((k) => lc(k.status) !== "done" && k.assignedTo && ids.has(String(k.assignedTo)));
  const due = open.filter((k) => k.dueDate && k.dueDate >= from && k.dueDate <= to).sort(byDate);
  const overdue = open.filter((k) => k.dueDate && k.dueDate < today).length;
  if (!due.length && !overdue) return null;
  const notStarted = due.filter((k) => lc(k.status || "todo") === "todo").length;
  const lines = [t(lang, "g.deadlines", { dept: esc(group.department || "") })];
  if (due.length) {
    lines.push(t(lang, "g.dueNext", { n: due.length, from: fmtDate(lang, from, nowMs), to: fmtDate(lang, to, nowMs) })
      + (notStarted ? ` ${t(lang, "g.notStarted", { n: notStarted })}` : ""), "");
    due.slice(0, 12).forEach((k) => lines.push(`• ${esc(clip(k.title, 70))} · ${fmtDate(lang, k.dueDate, nowMs)}${k.projectTitle ? ` · ${esc(clip(k.projectTitle, 40))}` : ""}`));
    if (due.length > 12) lines.push(`… +${due.length - 12}`);
  }
  if (overdue) lines.push("", t(lang, "g.overdueN", { n: overdue }));
  lines.push("", `🔗 <b>Open in dashboard</b>\n${siteUrl}/app/departments/${encodeURIComponent(group.department || "")}`);
  return lines.join("\n");
}

/** The head's private version: who has what due next week, and what's overdue (English). */
function deadlineHeadNote({ department, members, tasks, today }) {
  const ids = deptPeople(members, department);
  const from = plusDays(mondayOf(today), 7);
  const to = plusDays(from, 6);
  const rows = new Map();
  (tasks || []).forEach((k) => {
    if (lc(k.status) === "done" || !k.assignedTo || !ids.has(String(k.assignedTo)) || !k.dueDate) return;
    const kind = k.dueDate < today ? "late" : k.dueDate >= from && k.dueDate <= to ? "due" : null;
    if (!kind) return;
    const name = nameOf(members, k.assignedTo) || "—";
    const r = rows.get(name) || { due: 0, todo: 0, late: 0 };
    r[kind] += 1;
    if (kind === "due" && lc(k.status || "todo") === "todo") r.todo += 1;
    rows.set(name, r);
  });
  if (!rows.size) return null;
  const lines = [`⏳ <b>${esc(department)} — next week, by person</b> (only you get this)`, ""];
  [...rows.entries()].sort((a, b) => (b[1].late - a[1].late) || (b[1].due - a[1].due) || a[0].localeCompare(b[0])).forEach(([name, r]) => {
    const bits = [r.due ? `${r.due} due${r.todo ? ` (${r.todo} not started)` : ""}` : "", r.late ? `${r.late} overdue` : ""].filter(Boolean);
    lines.push(`• ${esc(name)} — ${bits.join(", ")}`);
  });
  return lines.join("\n");
}

const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(",", ".").replace(/\s/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

/**
 * A finished project's SMART target when it was reached ("22 of 20 stalls"),
 * else "". The twin of targetHitText in highlights.mjs (ESM; a test compares them).
 */
function targetHit(p = {}) {
  const actual = num(p.actualValue);
  const target = num(p.targetValue);
  if (actual === null || target === null || target <= 0 || actual < target) return "";
  const unit = typeof p.targetUnit === "string" ? p.targetUnit.trim() : "";
  const f = (n) => n.toLocaleString("en-GB");
  return `${f(actual)} of ${f(target)}${unit ? ` ${unit}` : ""}`;
}

/**
 * Friday: what the department got done this week (Monday 00:00 Tashkent on).
 * data: { tasks (with doneAt), projects, events, kudos: [{ from, to }] }. Names
 * only the people who finished most — never anyone who didn't — and who thanked
 * whom (thank-yous aren't posted one by one any more). null for a blank week.
 */
function weeklyWins({ group, members, data, today, siteUrl }) {
  const lang = LANGS.includes(group.lang) ? group.lang : "en";
  const ids = deptPeople(members, group.department);
  const roster = deptRoster(members, group.department);
  const monday = mondayOf(today);
  const since = new Date(Date.parse(`${monday}T00:00:00+05:00`)).toISOString();
  const doneTasks = (data.tasks || []).filter((k) => lc(k.status) === "done" && k.doneAt && String(k.doneAt) >= since
    && k.assignedTo && ids.has(String(k.assignedTo)));
  const finished = (data.projects || []).filter((p) => ["done", "archived"].includes(lc(p.status)) && p.completedAt
    && String(p.completedAt) >= since && belongsToDept("projects", p, roster));
  const held = (data.events || []).filter((e) => e.date && e.date >= monday && e.date <= today
    && !["cancelled", "denied", "proposed"].includes(lc(e.status)) && belongsToDept("events", e, roster));
  const fullName = (id) => {
    const m = (members || []).find((x) => x && !isArchived(x) && (x.id === id || x.uid === id));
    return m && String(m.name || "").trim() ? m.name : null;
  };
  const thanks = (data.kudos || []).filter((k) => k && ids.has(String(k.to)))
    .map((k) => ({ from: fullName(k.from), to: fullName(k.to) })).filter((k) => k.from && k.to);
  if (!doneTasks.length && !finished.length && !held.length && !thanks.length) return null;

  const tally = new Map();
  doneTasks.forEach((k) => { const n = nameOf(members, k.assignedTo); if (n) tally.set(n, (tally.get(n) || 0) + 1); });
  const top = [...tally.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([n]) => esc(n));

  const lines = [t(lang, "g.wins", { dept: esc(group.department || "") }), ""];
  if (doneTasks.length) lines.push(t(lang, "g.winsTasks", { n: doneTasks.length }));
  finished.slice(0, 5).forEach((p) => {
    const hit = targetHit(p);
    lines.push(t(lang, "g.winsProject", { title: esc(clip(p.title, 60)) }) + (hit ? ` · ${t(lang, "g.winsHit", { result: esc(hit) })}` : ""));
  });
  held.slice(0, 5).forEach((e) => {
    const n = Array.isArray(e.going) ? e.going.length : 0;
    lines.push(t(lang, "g.winsEvent", { title: esc(clip(e.title, 60)) }) + (n ? ` · ${t(lang, "g.wentN", { n })}` : ""));
  });
  if (thanks.length) {
    lines.push("", t(lang, "g.winsThanks", { n: thanks.length }));
    thanks.slice(0, 8).forEach((k) => lines.push(kudosGroupText(group, k.from, k.to, "")));
    if (thanks.length > 8) lines.push(`… +${thanks.length - 8}`);
  }
  if (top.length) lines.push("", t(lang, "g.winsTop", { names: top.join(", ") }));
  lines.push("", `🔗 <b>Open in dashboard</b>\n${siteUrl}/app/departments/${encodeURIComponent(group.department || "")}`);
  return lines.join("\n");
}

module.exports = {
  ID_RE, CHAT_RE, POSTS, POST_KEYS, OFF_BY_DEFAULT, postOn, wantsPost, morningSkipped,
  parseGroupCallback, isHeadOf, headedDepartments, setupDenial, DENIAL_REPLY, applyGroupOp,
  welcomeText, welcomeKeyboard, setupMenu, doneText, infoOf,
  deptPeople, deptRoster, involvesDept, deptShare, belongsToDept, isGroupMeeting, postsTo, deptSummary, birthdayText, kudosGroupText,
  eventsToday, eventDayText,
  parseTaskPick, TASK_TTL_MS, taskFromCommand, taskProjectChoices, taskPickKeyboard, decideTaskPick, newGroupTask, taskAddedText, taskForYouText,
  mondayOf, weeklyPostDue, deadlineHeadsUp, deadlineHeadNote, weeklyWins, targetHit,
};
