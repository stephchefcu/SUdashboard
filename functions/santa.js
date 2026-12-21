// Secret Santa — a TEMPORARY, self-contained feature (since 2026-12-11).
//
// One public page, /santa: anyone with the link joins with a name and a
// wishlist and gets a private personal link (a random key; only its SHA-256 is
// stored). No sign-in, nothing tied to member accounts. The organiser — an admin
// (by claim, requireAdmin) whose sign-in email is the organiser's (isOrganiser,
// santaDraw.js; since 2026-12-21 no other admin) — manages it on the same page: settings, the list (edit / delete),
// Start (the draw), Shuffle again, Remove the pairs (undo the draw), a new link
// for someone who lost theirs, End.
//
// Who has whom is server-only: santa/draw holds the pairs, and the rules deny
// every santa collection to every client, admins included. A participant sees
// only their own person, through their key. Not even an admin can list pairs.
//
// Data (all deleted by End):
//   santa/config         { open, budget, date, time, place, createdAt, startedAt }
//   santa/draw           { pairs: { giverId: receiverId } }
//   santaPeople/{id}     { id, name, likes, dislikes, size, giftReady, tokenHash, createdAt }
//   santaThrottle/{key}  joins per network per 10 minutes
//
// To remove it for good: delete this file, santaDraw(.test).js, src/santa/, the
// /santa route in src/App.jsx, the two exports in index.js and the santa block
// in firestore.rules (+ its test), then delete the two deployed functions by
// hand — CI never deletes a function (no --force):
//   npx firebase-tools functions:delete santa santaAdmin --project su-dashboard-e7250

const admin = require("firebase-admin");
const crypto = require("crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { requireAdmin, writeAudit } = require("./shared");
const sd = require("./santaDraw");

const MAX_PEOPLE = 300;
const JOINS_PER_WINDOW = 30; // per network per 10 minutes — a campus shares one address
const WINDOW_MS = 10 * 60e3;

const randInt = (n) => crypto.randomInt(n);
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const newKey = () => crypto.randomBytes(24).toString("base64url");
const newId = () => crypto.randomBytes(9).toString("base64url").replace(/[^A-Za-z0-9]/g, "x");

const refs = (db) => ({
  config: db.collection("santa").doc("config"),
  draw: db.collection("santa").doc("draw"),
  people: db.collection("santaPeople"),
});

async function personByKey(db, key) {
  if (typeof key !== "string" || key.length < 16 || key.length > 64) return null;
  const snap = await refs(db).people.where("tokenHash", "==", sha(key)).limit(1).get();
  return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
}

const countPeople = async (db) => (await refs(db).people.count().get()).data().count;

/** What the page shows: the event, and — with a valid key — you and your person. */
async function info(db, key) {
  const r = refs(db);
  const cfgSnap = await r.config.get();
  if (!cfgSnap.exists) return { running: false };
  const c = cfgSnap.data();
  const started = !!c.startedAt;
  const [count, me] = await Promise.all([countPeople(db), key ? personByKey(db, key) : null]);
  let match = null;
  if (me && started) {
    const pairs = ((await r.draw.get()).data() || {}).pairs || {};
    const rid = pairs[me.id];
    if (rid) {
      const rs = await r.people.doc(rid).get();
      match = rs.exists ? sd.publicEntry(rs.data()) : null;
    }
  }
  return {
    running: true,
    open: c.open !== false, budget: c.budget || "", date: c.date || "", time: c.time || "", place: c.place || "",
    started, count,
    me: me ? { ...sd.publicEntry(me), giftReady: me.giftReady === true } : null,
    badKey: !!key && !me,
    match,
  };
}

/** A network's joins in this 10-minute window (an address hash, never the address). */
async function throttle(db, request) {
  const h = request.rawRequest && request.rawRequest.headers ? request.rawRequest.headers["x-forwarded-for"] : "";
  const ip = String(h || "").split(",")[0].trim() || (request.rawRequest && request.rawRequest.ip) || "unknown";
  const ref = db.collection("santaThrottle").doc(sha(`santa|${ip}|${Math.floor(Date.now() / WINDOW_MS)}`).slice(0, 32));
  const ok = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const n = s.exists ? (s.data().count || 0) : 0;
    if (n >= JOINS_PER_WINDOW) return false;
    tx.set(ref, { count: n + 1 });
    return true;
  });
  if (!ok) throw new HttpsError("resource-exhausted", "Too many people joined from here just now — try again in a few minutes.");
}

const bad = (msg) => new HttpsError("invalid-argument", msg);
const fail = (msg) => new HttpsError("failed-precondition", msg);

/** The public side: info / join / update. No sign-in. */
exports.santa = onCall(async (request) => {
  const d = request.data || {};
  const db = admin.firestore();
  const r = refs(db);

  if (d.op === "info") return info(db, typeof d.key === "string" ? d.key : "");

  if (d.op === "join") {
    const cfg = await r.config.get();
    if (!cfg.exists) throw fail("Secret Santa isn’t running right now.");
    if (cfg.data().open === false) throw fail("Joining is closed.");
    const checked = sd.cleanEntry(d);
    if (!checked.ok) throw bad(checked.error);
    if ((await countPeople(db)) >= MAX_PEOPLE) throw fail("Secret Santa is full.");
    // Same name as someone in already? Most likely they lost their link (or
    // joined twice): ask first. The page asks the person and retries with
    // sameNameOk when it really is someone else.
    if (d.sameNameOk !== true) {
      const key = sd.nameKey(checked.entry.name);
      const names = (await r.people.select("name").get()).docs.map((x) => x.get("name"));
      const twin = names.find((n) => sd.nameKey(n) === key);
      if (twin) throw new HttpsError("already-exists", `Someone called ${twin} has already joined.`, { sameName: twin });
    }
    await throttle(db, request);
    const key = newKey();
    const id = newId();
    await db.runTransaction(async (tx) => {
      const [c, dr] = await Promise.all([tx.get(r.config), tx.get(r.draw)]);
      if (!c.exists) throw fail("Secret Santa isn’t running right now.");
      tx.set(r.people.doc(id), { id, ...checked.entry, giftReady: false, tokenHash: sha(key), createdAt: new Date().toISOString() });
      // Joined after the start: slotted into the draw at once.
      if (c.data().startedAt) {
        const pairs = (dr.data() || {}).pairs || {};
        tx.set(r.draw, { pairs: sd.addToDraw(pairs, id, randInt) });
      }
    });
    return { key, ...(await info(db, key)) };
  }

  if (d.op === "update") {
    const me = await personByKey(db, d.key);
    if (!me) throw fail("This link doesn’t work any more — ask an admin for a new one.");
    const checked = sd.cleanEntry({ ...sd.publicEntry(me), ...pick(d, ["name", "likes", "dislikes", "size"]) });
    if (!checked.ok) throw bad(checked.error);
    await r.people.doc(me.id).update({ ...checked.entry, giftReady: typeof d.giftReady === "boolean" ? d.giftReady : me.giftReady === true });
    return info(db, d.key);
  }

  throw bad("Unknown request.");
});

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => typeof o[k] === "string").map((k) => [k, o[k]]));

/** Everything an admin sees: settings and people — never the pairs. */
async function adminView(db) {
  const r = refs(db);
  const [cfg, snap] = await Promise.all([r.config.get(), r.people.orderBy("createdAt").get()]);
  const people = snap.docs.map((s) => {
    const p = s.data();
    return { id: s.id, ...sd.publicEntry(p), giftReady: p.giftReady === true, createdAt: p.createdAt || "" };
  });
  // Likely duplicates (same name, any case / accents / order), for the admin to tidy.
  const twins = sd.sameNames(people);
  const nameOf = Object.fromEntries(people.map((p) => [p.id, p.name]));
  people.forEach((p) => { p.sameAs = (twins[p.id] || []).map((id) => nameOf[id]); });
  const c = cfg.exists ? cfg.data() : null;
  return {
    config: c ? { open: c.open !== false, budget: c.budget || "", date: c.date || "", time: c.time || "", place: c.place || "" } : null,
    started: !!(c && c.startedAt),
    startedAt: (c && c.startedAt) || null,
    people,
    giftsReady: people.filter((p) => p.giftReady).length,
    duplicates: people.filter((p) => p.sameAs.length).length,
  };
}

/** The admin side. Every op re-checks the admin (requireAdmin: fresh claims, not archived). */
exports.santaAdmin = onCall(async (request) => {
  await requireAdmin(request, "Only admins can manage Secret Santa.");
  // …and only the organiser among them, by the account's current email (read fresh).
  const account = await admin.auth().getUser(request.auth.uid);
  if (!sd.isOrganiser(account.email, process.env.SANTA_ORGANISERS)) {
    throw new HttpsError("permission-denied", "Only the Secret Santa organiser can manage it.");
  }
  const d = request.data || {};
  const db = admin.firestore();
  const r = refs(db);

  switch (d.op) {
    case "list":
      return adminView(db);

    case "settings": {
      const checked = sd.cleanSettings(d);
      if (!checked.ok) throw bad(checked.error);
      const cfg = await r.config.get();
      await r.config.set({ ...checked.settings, ...(cfg.exists ? {} : { createdAt: new Date().toISOString(), startedAt: null }) }, { merge: true });
      return adminView(db);
    }

    case "edit": {
      const ref = r.people.doc(String(d.id || "x"));
      const s = await ref.get();
      if (!s.exists) throw fail("That person isn’t in Secret Santa any more.");
      const checked = sd.cleanEntry({ ...sd.publicEntry(s.data()), ...pick(d, ["name", "likes", "dislikes", "size"]) });
      if (!checked.ok) throw bad(checked.error);
      await ref.update(checked.entry);
      return adminView(db);
    }

    case "delete": {
      const id = String(d.id || "x");
      await db.runTransaction(async (tx) => {
        const [s, c, dr] = await Promise.all([tx.get(r.people.doc(id)), tx.get(r.config), tx.get(r.draw)]);
        if (!s.exists) return;
        // After the start: whoever had them gets their person (santaDraw.removeFromDraw).
        if (c.exists && c.data().startedAt) tx.set(r.draw, { pairs: sd.removeFromDraw((dr.data() || {}).pairs || {}, id, randInt) });
        tx.delete(r.people.doc(id));
      });
      return adminView(db);
    }

    case "start": {
      const cfg = await r.config.get();
      if (!cfg.exists) throw fail("Save the settings first.");
      if (cfg.data().startedAt && d.again !== true) throw fail("Names are already drawn.");
      const ids = (await r.people.select().get()).docs.map((s) => s.id);
      if (ids.length < 2) throw fail("At least 2 people need to join first.");
      const pairs = sd.draw(ids, randInt);
      if (!sd.isValidDraw(pairs, ids)) throw new HttpsError("internal", "The draw went wrong — try again.");
      const batch = db.batch();
      batch.set(r.draw, { pairs });
      batch.update(r.config, { startedAt: new Date().toISOString() });
      await batch.commit();
      await writeAudit(db, request, d.again ? "santa-reshuffle" : "santa-start", { details: `${ids.length} people` });
      return adminView(db);
    }

    case "undraw": {
      // Remove the pairs: back to "not drawn yet". The draw is deleted, not
      // kept anywhere, so nobody (admins included) can ever see it; "gift ready"
      // meant ready for that person, so it goes too. Joining and Start work as
      // before the draw. (At most MAX_PEOPLE + 2 writes: one batch.)
      const cfg = await r.config.get();
      if (!cfg.exists) throw fail("Secret Santa isn’t running right now.");
      if (!cfg.data().startedAt) throw fail("Names haven’t been drawn yet.");
      const ready = await r.people.where("giftReady", "==", true).get();
      const batch = db.batch();
      batch.delete(r.draw);
      batch.update(r.config, { startedAt: null });
      ready.docs.forEach((x) => batch.update(x.ref, { giftReady: false }));
      await batch.commit();
      await writeAudit(db, request, "santa-undraw");
      return adminView(db);
    }

    case "relink": {
      const ref = r.people.doc(String(d.id || "x"));
      const s = await ref.get();
      if (!s.exists) throw fail("That person isn’t in Secret Santa any more.");
      const key = newKey();
      await ref.update({ tokenHash: sha(key) });
      await writeAudit(db, request, "santa-new-link", { name: s.data().name || "" });
      return { key };
    }

    case "end": {
      for (const col of ["santaPeople", "santaThrottle"]) {
        for (;;) {
          const snap = await db.collection(col).limit(400).get(); // eslint-disable-line no-await-in-loop
          if (snap.empty) break;
          const batch = db.batch();
          snap.docs.forEach((s) => batch.delete(s.ref));
          await batch.commit(); // eslint-disable-line no-await-in-loop
        }
      }
      await Promise.all([r.draw.delete(), r.config.delete()]);
      await writeAudit(db, request, "santa-end");
      return adminView(db);
    }

    default:
      throw bad("Unknown request.");
  }
});
