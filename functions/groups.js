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
  { key: "projects", label: "New projects" },
  { key: "meetings", label: "Department meetings" },
  { key: "announcements", label: "Admin notices" },
  { key: "morning", label: "Morning summary at 8:00" },
  { key: "digest", label: "Weekly digest on Monday" },
  { key: "celebrations", label: "Birthdays and thanks" },
];
const POST_KEYS = new Set(POSTS.map((p) => p.key));

/** Is this group set up for a department, with `key` switched on? */
function wantsPost(group, key) {
  return !!group && group.status === "active" && group.kind !== "su" && !!group.deptId
    && !(group.posts && group.posts[key] === false);
}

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
  if (op === "post") return { posts: { ...(g.posts || {}), [arg]: !!g.posts && g.posts[arg] === false } };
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
    "Then I'll post the department's news here: new events and projects, meetings, a morning summary, a weekly digest — in the language you choose.",
    "",
    "I don't read the chat. Commands: /today · /tasks · /week",
  ].join("\n");
}
const welcomeKeyboard = (chatId) => ({ inline_keyboard: [[{ text: "⚙️ Set up", callback_data: cb("start", chatId) }]] });

const postList = (group, lang) => POSTS.filter((p) => !(group.posts && group.posts[p.key] === false)).map((p) => t(lang, `gp.${p.key}`));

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
  const on = (k) => !(group.posts && group.posts[k] === false);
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

const listOf = (v) => (Array.isArray(v) ? v : []);
const peopleOf = (item) => [item.createdBy, item.organizer, item.proposedBy, item.author, ...listOf(item.assignedMembers), ...listOf(item.attendees)]
  .filter((x) => typeof x === "string" && x);

/** Does the item involve the department — its owner or anyone on it (as the Department page counts it)? */
const involvesDept = (item, ids) => !!item && peopleOf(item).some((x) => ids.has(String(x)));

/** A meeting is the department's news only with 3+ people — never a one-to-one. */
const isGroupMeeting = (m) => new Set([m.organizer, ...listOf(m.attendees)].filter(Boolean)).size >= 3;

/** Should this new item be posted to a group of this department? */
function postsTo(col, item, ids) {
  if (col === "notices") return !!item; // an admin notice is for everyone: every group that posts them
  if (!item || !isLiveItem(item)) return false;
  if (col === "meetings" && !isGroupMeeting(item)) return false;
  if (col === "announcements") return [item.author, item.createdBy, item.proposedBy].some((x) => x && ids.has(String(x)));
  return involvesDept(item, ids);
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
function deptSummary({ group, members, data, range, today, weekEnd, siteUrl, nowMs = Date.now(), onDemand = false }) {
  const lang = LANGS.includes(group.lang) ? group.lang : "en";
  const dept = esc(group.department || "");
  const ids = deptPeople(members, group.department);
  const open = (k) => lc(k.status) !== "done";
  const until = range === "today" ? today : weekEnd;
  let tasks = (data.tasks || []).filter((k) => open(k) && k.assignedTo && ids.has(String(k.assignedTo)));
  if (range !== "tasks") tasks = tasks.filter((k) => k.dueDate && k.dueDate <= until);
  tasks = tasks.sort(byDate).slice(0, 15);
  const inRange = (d) => d && d >= today && d <= until;
  const meetings = range === "tasks" ? [] : (data.meetings || [])
    .filter((m) => isLiveItem(m) && inRange(m.date) && isGroupMeeting(m) && involvesDept(m, ids)).sort(byDate).slice(0, 10);
  const events = range === "tasks" ? [] : (data.events || [])
    .filter((e) => isLiveItem(e) && inRange(e.date) && involvesDept(e, ids)).sort(byDate).slice(0, 10);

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

module.exports = {
  ID_RE, CHAT_RE, POSTS, POST_KEYS, wantsPost,
  parseGroupCallback, isHeadOf, headedDepartments, setupDenial, DENIAL_REPLY, applyGroupOp,
  welcomeText, welcomeKeyboard, setupMenu, doneText, infoOf,
  deptPeople, involvesDept, isGroupMeeting, postsTo, deptSummary, birthdayText, kudosGroupText,
};
