// Daily birthday greetings on Telegram, run from the hourly sendReminders job.
// From 09:00 Tashkent, once per day (a botState/birthdays-YYYY-MM-DD marker is
// created atomically, so a second run that day does nothing): the person gets
// a "Happy birthday", and their department's other linked members a heads-up.
// I/O (db, send, now) is injected so it can be exercised against the emulator.

const { birthdayMessages } = require("./social");
const { wants } = require("./telegramBot");

const tashkent = (ms) => new Date(ms + 5 * 3600e3);

async function sendBirthdayGreetings({ db, send, now = Date.now() }) {
  if (tashkent(now).getUTCHours() < 9) return 0;
  const day = tashkent(now).toISOString().slice(0, 10);
  try {
    await db.collection("botState").doc(`birthdays-${day}`).create({ at: new Date(now).toISOString() });
  } catch (err) {
    if (err && (err.code === 6 || /already exists/i.test(String(err.message)))) return 0; // done today
    throw err;
  }
  const snap = await db.collection("members").get();
  const members = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  let sent = 0;
  const byId = new Map(members.map((m) => [m.id, m]));
  for (const { sends } of birthdayMessages(members, now)) {
    // Members who switched "Thanks and birthdays" off (members.notify.social) are skipped.
    const mine = sends.filter((s) => wants(byId.get(s.uid), "social"));
    // eslint-disable-next-line no-await-in-loop
    const results = await Promise.all(mine.map((s) => send(s.chatId, s.text)));
    sent += results.filter(Boolean).length;
  }
  return sent;
}

module.exports = { sendBirthdayGreetings };
