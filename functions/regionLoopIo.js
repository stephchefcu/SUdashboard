// "Your department" — weekly reports, reminders, alerts (phase 3) and the
// month's best head of region (phase 4): the I/O. What to send and when is in
// regionLoop.js; colours, report statuses and scores in regionHealth.mjs (the
// same module the app uses, so the bot and the map never disagree).
//
// regions/{id}/reports/{week}  the head of region's report (clients; the rules
//                              decide who writes and who reviews).
// regions/{id}.reportWeeks     the server's summary of the last weeks (sent? on
//                              time?), so every member's map can count it
//                              without reading the reports themselves.
// botState/r…                  "sent once" markers; botState/ralert-<region>
//                              the last colour an alert was decided on.

const admin = require("firebase-admin");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { TELEGRAM_BOT_TOKEN, SITE_URL, tgSendMsg, isArchivedMember } = require("./shared");
const i18n = require("./i18n");
const R = require("./regions");
const L = require("./regionLoop");
const { callerOf, regionAndDept } = require("./regionsIo");

const H = () => import("./regionHealth.mjs");
const docs = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));
const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;
const REMIND_GAP_MS = 3 * 3600e3; // "Remind everyone missing": at most every 3 hours

async function claimOnce(db, id) {
  try {
    await db.collection("botState").doc(id).create({ at: new Date().toISOString() });
    return true;
  } catch {
    return false;
  }
}

/** The member doc a region / department names (member doc id, or an Auth uid). */
const memberBy = (members, id) => (id ? members.find((m) => R.idsOf(m).includes(String(id))) : null);
const reachable = (m) => !!m && !!m.telegramChatId && !isArchivedMember(m);
async function send(member, text) {
  if (!reachable(member) || !text) return false;
  return (await tgSendMsg(member.telegramChatId, text, null, i18n.langOf(member))) !== null;
}
/** The head and deputies (by uid or member id), as member docs. */
const leadsOf = (dept, members) => [dept.headId, ...(Array.isArray(dept.deputyIds) ? dept.deputyIds : [])]
  .map((id) => memberBy(members, id)).filter(Boolean)
  .filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i);
/** Who reviews a region's report: its manager, or the leads when it has none. */
function reviewersOf(region, dept, members) {
  const mgr = memberBy(members, region.managerId);
  return mgr && !isArchivedMember(mgr) ? [mgr] : leadsOf(dept, members);
}

const regionsOfDept = async (db, deptId) => docs(await db.collection("regions").where("deptId", "==", deptId).get());
const reportRef = (db, regionId, week) => db.collection("regions").doc(regionId).collection("reports").doc(week);
async function recentReports(db, regionId) {
  const snap = await db.collection("regions").doc(regionId).collection("reports").orderBy("week", "desc").limit(8).get();
  return docs(snap);
}

/** Rewrite region.reportWeeks from its reports (only when it changed). */
async function refreshReportWeeks(db, region, rules, h, now = Date.now()) {
  const summary = rules.on ? h.summariseReports(await recentReports(db, region.id), { rules, now }) : [];
  if (JSON.stringify(summary) === JSON.stringify(region.reportWeeks || [])) return region;
  await db.collection("regions").doc(region.id).update({ reportWeeks: summary });
  return { ...region, reportWeeks: summary };
}

/**
 * This week's reminder to every head of region whose report isn't sent yet (a
 * report sent back for changes counts as not sent). Returns { sent, notLinked }.
 */
async function sendReportReminders(db, { regions, members, rules, h, now = Date.now() }) {
  const week = h.mondayOf(h.tashkentDay(now));
  let sent = 0; let notLinked = 0;
  for (const region of regions) {
    const head = memberBy(members, region.headId);
    if (!head || isArchivedMember(head)) continue;
    // eslint-disable-next-line no-await-in-loop
    const rs = await reportRef(db, region.id, week).get();
    const status = rs.exists ? rs.data().status : null;
    if (["sent", "approved"].includes(status)) continue;
    if (!reachable(head)) { notLinked += 1; continue; }
    const text = L.reminderText({
      lang: i18n.langOf(head), region: region.name, regionId: region.id, week, dueDay: rules.dueDay, changes: status === "changes", siteUrl: SITE_URL, nowMs: now,
    });
    // eslint-disable-next-line no-await-in-loop
    if (await send(head, text)) sent += 1;
  }
  return { sent, notLinked };
}

/** Events of the last 40 days (enough for 30-day signals and last month's score). */
async function recentEvents(db, now) {
  const from = new Date(now + 5 * 3600e3 - 40 * 864e5).toISOString().slice(0, 10);
  return docs(await db.collection("events").where("date", ">=", from).get());
}

/**
 * The hourly part (from sendReminders): per department with regions, once a
 * day the report summaries on the region docs and the red alerts; Monday's
 * summaries; this week's reminder; the 1st's best head of region.
 */
async function runRegionLoop(db, now = Date.now()) {
  const depts = docs(await db.collection("departments").get()).filter((d) => R.hasRegions(d));
  if (!depts.length) return 0;
  const h = await H();
  const l = L.local(now);
  let members = null;
  let events = null;
  const allMembers = async () => (members = members || docs(await db.collection("members").get()));
  const allEvents = async () => (events = events || await recentEvents(db, now));
  let sent = 0;

  for (const dept of depts) {
    const rules = h.reportRules(dept);
    const health = h.healthState(dept, now);
    const due = {
      daily: L.dailyDue(now),
      reminder: L.reminderDue(rules, now),
      summary: L.summaryDue(rules, now),
      best: L.bestDue(now),
    };
    if (!due.daily && !due.reminder && !due.summary && !due.best) continue;
    // eslint-disable-next-line no-await-in-loop
    let regions = await regionsOfDept(db, dept.id);
    if (!regions.length) continue;

    // eslint-disable-next-line no-await-in-loop
    if (due.daily && await claimOnce(db, `rday-${dept.id}-${l.day}`)) {
      const ms = await allMembers(); // eslint-disable-line no-await-in-loop
      const evs = await allEvents(); // eslint-disable-line no-await-in-loop
      if (rules.on) {
        const fresh = [];
        // eslint-disable-next-line no-await-in-loop
        for (const r of regions) fresh.push(await refreshReportWeeks(db, r, rules, h, now));
        regions = fresh;
      }
      // Red alerts — only once automatic colours are on (the trial counts: managers see them).
      if (health.started) {
        for (const r of regions) {
          const key = (h.regionHealth(r, { dept, events: evs, seen: true, now }) || {}).key || null;
          const ref = db.collection("botState").doc(`ralert-${r.id}`);
          // eslint-disable-next-line no-await-in-loop
          const prev = (await ref.get()).data();
          // eslint-disable-next-line no-await-in-loop
          await ref.set({ colour: key, day: l.day });
          if (!L.alertDue(prev && prev.colour, key)) continue;
          for (const m of reviewersOf(r, dept, ms)) {
            // eslint-disable-next-line no-await-in-loop
            if (await send(m, L.alertText({ lang: i18n.langOf(m), region: r.name, regionId: r.id, siteUrl: SITE_URL }))) sent += 1;
          }
        }
      }
    }

    // Monday: last week's reports, to each manager and to the leads.
    // eslint-disable-next-line no-await-in-loop
    if (due.summary && await claimOnce(db, `rsum-${dept.id}-${l.day}`)) {
      const ms = await allMembers(); // eslint-disable-line no-await-in-loop
      const evs = await allEvents(); // eslint-disable-line no-await-in-loop
      const week = h.addDays(h.mondayOf(l.day), -7);
      const rows = [];
      for (const r of regions) {
        // eslint-disable-next-line no-await-in-loop
        const rs = await reportRef(db, r.id, week).get();
        const head = memberBy(ms, r.headId);
        const st = h.reportStatus(rs.exists ? rs.data() : null, { week, rules, hasHead: !!head && !isArchivedMember(head), now });
        const colour = health.started ? (h.regionHealth(r, { dept, events: evs, seen: true, now }) || {}).key || null : null;
        rows.push({ region: r, status: st.key, colour });
      }
      const counted = rows.filter((x) => !["noHead", "before"].includes(x.status));
      if (counted.length) {
        const byManager = new Map();
        rows.forEach((x) => { const m = memberBy(ms, x.region.managerId); if (m) byManager.set(m.id, [...(byManager.get(m.id) || []), x]); });
        for (const [id, list] of byManager) {
          const m = ms.find((x) => x.id === id);
          const text = L.summaryText({ lang: i18n.langOf(m), week, rows: list.map((x) => ({ region: x.region.name, status: x.status, colour: x.colour })), siteUrl: SITE_URL, nowMs: now });
          // eslint-disable-next-line no-await-in-loop
          if (await send(m, text)) sent += 1;
        }
        const sentN = counted.filter((x) => h.SENT.includes(x.status)).length;
        for (const m of leadsOf(dept, ms)) {
          const text = L.overviewText({
            lang: i18n.langOf(m), dept: dept.name, week, sent: sentN, n: counted.length,
            missing: counted.filter((x) => !h.SENT.includes(x.status)).map((x) => x.region.name),
            reds: rows.filter((x) => x.colour === "R").map((x) => x.region.name), siteUrl: SITE_URL, nowMs: now,
          });
          // eslint-disable-next-line no-await-in-loop
          if (await send(m, text)) sent += 1;
        }
      }
    }

    // This week's reminder to heads of region who haven't sent it.
    // eslint-disable-next-line no-await-in-loop
    if (due.reminder && await claimOnce(db, `rrem-${dept.id}-${h.mondayOf(l.day)}`)) {
      // eslint-disable-next-line no-await-in-loop
      sent += (await sendReportReminders(db, { regions, members: await allMembers(), rules, h, now })).sent;
    }

    // The 1st: last month's best head of region.
    const month = h.addMonths(l.day.slice(0, 7), -1);
    // eslint-disable-next-line no-await-in-loop
    if (due.best && await claimOnce(db, `rbest-${dept.id}-${month}`)) {
      const ms = await allMembers(); // eslint-disable-line no-await-in-loop
      const evs = await allEvents(); // eslint-disable-line no-await-in-loop
      const ranked = h.bestHeads(regions, { month, events: evs, reports: rules, now })
        .map((x) => ({ ...x, head: memberBy(ms, x.headId) }))
        .filter((x) => x.head && !isArchivedMember(x.head) && x.score > 0);
      if (ranked.length) {
        const top = ranked.slice(0, 3).map((x) => ({ name: x.head.name, region: x.name, score: x.score }));
        for (const m of leadsOf(dept, ms)) {
          // eslint-disable-next-line no-await-in-loop
          if (await send(m, L.bestText({ lang: i18n.langOf(m), dept: dept.name, month, top, siteUrl: SITE_URL }))) sent += 1;
        }
        const win = ranked[0];
        // eslint-disable-next-line no-await-in-loop
        if (await send(win.head, L.bestYouText({ lang: i18n.langOf(win.head), name: win.head.name, dept: dept.name, month, region: win.name, score: win.score, siteUrl: SITE_URL }))) sent += 1;
      }
    }
  }
  return sent;
}

/* ---------- Callables ---------- */

function checkWeek(week) {
  if (typeof week !== "string" || !WEEK_RE.test(week)) throw new HttpsError("invalid-argument", "Which week?");
  return week;
}

/** Like the rules' canSteerRegion: its manager (while in the department), the leads, admins — never its own head of region. */
function steersRegion(region, dept, who) {
  const ids = R.idsOf(who.member);
  if (region.headId && ids.includes(String(region.headId)) && R.inDept(dept, who.member)) return false;
  return who.isAdmin || R.isLead(dept, who.member)
    || (!!region.managerId && ids.includes(String(region.managerId)) && R.inDept(dept, who.member));
}

/** "Remind everyone missing" / one region's "Remind": at most once per `REMIND_GAP_MS` for each marker. */
async function claimReminder(db, id, by, now) {
  const ref = db.collection("botState").doc(id);
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const last = s.exists ? Date.parse(s.data().at || "") : NaN;
    if (Number.isFinite(last) && now - last < REMIND_GAP_MS) return false;
    tx.set(ref, { at: new Date(now).toISOString(), by });
    return true;
  });
}

/**
 * After a report is sent or reviewed (the app writes it; the rules decide who
 * may): the region's summary is refreshed at once, and the other side is told —
 * its reviewers when it's sent, the head of region when it's approved or sent
 * back. Each state is told once (a marker per sent / review time), so calling
 * it again does nothing.
 */
exports.regionReportChanged = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  const db = admin.firestore();
  const who = await callerOf(request, db);
  const d = request.data || {};
  const { region, dept } = await regionAndDept(db, d.regionId);
  const week = checkWeek(d.week);
  const ids = R.idsOf(who.member);
  // Like the rules: a head of region or manager only while still in the department.
  const isWriter = !!region.headId && ids.includes(String(region.headId)) && R.inDept(dept, who.member);
  if (!isWriter && !steersRegion(region, dept, who)) throw new HttpsError("permission-denied", "Only the head of this region, its manager or the department's leads.");
  const h = await H();
  const now = Date.now();
  const rules = h.reportRules(dept);
  await refreshReportWeeks(db, region, rules, h, now);
  const rs = await reportRef(db, region.id, week).get();
  if (!rs.exists) return { told: 0 };
  const rep = rs.data();
  const members = docs(await db.collection("members").get());
  let told = 0;
  if (rep.status === "sent") {
    // Once per round: the first send, then once after each "changes" — not on every
    // edit of a sent report (each save stamps a new sentAt).
    const round = h.toMs(rep.reviewedAt);
    if (await claimOnce(db, `rrep-${region.id}-${week}-sent-${Number.isFinite(round) ? round : 0}`)) {
      const writer = memberBy(members, rep.by);
      for (const m of reviewersOf(region, dept, members).filter((x) => !writer || x.id !== writer.id)) {
        // eslint-disable-next-line no-await-in-loop
        if (await send(m, L.sentText({ lang: i18n.langOf(m), region: region.name, regionId: region.id, week, name: writer ? writer.name : "—", siteUrl: SITE_URL, nowMs: now }))) told += 1;
      }
    }
  } else if (["approved", "changes"].includes(rep.status)) {
    const stamp = h.toMs(rep.reviewedAt);
    if (Number.isFinite(stamp) && await claimOnce(db, `rrep-${region.id}-${week}-${rep.status}-${stamp}`)) {
      const writer = memberBy(members, rep.by);
      const reviewer = memberBy(members, rep.reviewedBy);
      if (writer && await send(writer, L.reviewedText({
        lang: i18n.langOf(writer), status: rep.status, region: region.name, regionId: region.id, week,
        name: reviewer ? reviewer.name : "—", note: rep.reviewNote, siteUrl: SITE_URL, nowMs: now,
      }))) told += 1;
    }
  }
  return { told };
});

/** "Remind everyone missing" (leads): this week's reminder now, at most every 3 hours. */
exports.regionReportRemind = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  const db = admin.firestore();
  const who = await callerOf(request, db);
  const deptId = String((request.data || {}).deptId || "");
  if (!deptId || deptId.length > 128 || deptId.includes("/")) throw new HttpsError("invalid-argument", "Which department?");
  const ds = await db.collection("departments").doc(deptId).get();
  const dept = ds.exists ? { ...ds.data(), id: ds.id } : null;
  if (!dept || !R.hasRegions(dept)) throw new HttpsError("not-found", "That department has no regions.");
  if (!who.isAdmin && !R.isLead(dept, who.member)) throw new HttpsError("permission-denied", "Only the department's head, a deputy or an admin can do this.");
  const h = await H();
  const rules = h.reportRules(dept);
  if (!rules.on) throw new HttpsError("failed-precondition", "Weekly reports aren't on yet.");
  const now = Date.now();
  if (!await claimReminder(db, `rremnow-${dept.id}`, who.member.id, now)) throw new HttpsError("failed-precondition", "Everyone missing was reminded less than 3 hours ago.");
  const [regions, members] = await Promise.all([regionsOfDept(db, dept.id), db.collection("members").get().then(docs)]);
  return sendReportReminders(db, { regions, members, rules, h, now });
});

/**
 * One region's "Remind" (its manager, the leads, admins): the bot asks its head
 * of region for the oldest report still owed, at most every 3 hours per region.
 */
exports.regionReportRemindOne = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  const db = admin.firestore();
  const who = await callerOf(request, db);
  const { region, dept } = await regionAndDept(db, (request.data || {}).regionId);
  if (!dept || !R.hasRegions(dept)) throw new HttpsError("not-found", "That department has no regions.");
  if (!steersRegion(region, dept, who)) throw new HttpsError("permission-denied", "Only this region's manager or the department's leads can do this.");
  const h = await H();
  const now = Date.now();
  const rules = h.reportRules(dept);
  if (!rules.on) throw new HttpsError("failed-precondition", "Weekly reports aren't on yet.");
  const [reports, members] = await Promise.all([recentReports(db, region.id), db.collection("members").get().then(docs)]);
  const todo = h.reportTodos(region, { rules, reports, now })[0];
  if (!todo) throw new HttpsError("failed-precondition", `${region.name} has no report to send right now.`);
  const head = memberBy(members, region.headId);
  if (!reachable(head)) throw new HttpsError("failed-precondition", `${(head && head.name) || "The head of region"} isn't on Telegram with the bot. Message them yourself.`);
  if (!await claimReminder(db, `rremone-${region.id}`, who.member.id, now)) throw new HttpsError("failed-precondition", `${head.name} was reminded less than 3 hours ago.`);
  await send(head, L.reminderText({
    lang: i18n.langOf(head), region: region.name, regionId: region.id, week: todo.week, dueDay: rules.dueDay,
    changes: todo.key === "changes", late: now > h.weekDue(todo.week, rules.dueDay), siteUrl: SITE_URL, nowMs: now,
  }));
  return { name: head.name };
});

module.exports = { ...exports, runRegionLoop, sendReportReminders, refreshReportWeeks };
