// Sign-in from the Telegram Mini App (the dashboard opened inside Telegram).
// Telegram hands the page `initData`: the user's Telegram id and a timestamp,
// signed with our bot token. Only Telegram (and we) know the token, so a valid
// signature proves the page really was opened by that Telegram user.
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
// Pure (node crypto only); unit-tested in telegramAuth.test.js.

const crypto = require("crypto");

const MAX_AGE_SEC = 3600; // initData older than an hour is refused (replays)

function dataCheckString(params) {
  return [...params.entries()]
    .filter(([k]) => k !== "hash")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
}

function sign(params, botToken) {
  const secret = crypto.createHmac("sha256", "WebAppData").update(String(botToken)).digest();
  return crypto.createHmac("sha256", secret).update(dataCheckString(params)).digest("hex");
}

/**
 * @returns {{ user: { id: number, first_name?: string }, authDate: number } | null}
 *   null when the signature is wrong, the data is old, or there is no user.
 */
function verifyWebAppInitData(initData, botToken, nowSec = Math.floor(Date.now() / 1000), maxAgeSec = MAX_AGE_SEC) {
  if (!initData || typeof initData !== "string" || initData.length > 4096 || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash") || "";
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  const expected = Buffer.from(sign(params, botToken), "hex");
  const given = Buffer.from(hash, "hex");
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  const authDate = Number(params.get("auth_date"));
  if (!authDate || nowSec - authDate > maxAgeSec || authDate - nowSec > 60) return null;
  let user = null;
  try { user = JSON.parse(params.get("user") || "null"); } catch { return null; }
  if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) return null;
  return { user, authDate };
}

/** Build signed initData the way Telegram does (tests and the e2e suite). */
function buildInitData(fields, botToken) {
  const params = new URLSearchParams();
  Object.entries(fields).forEach(([k, v]) => params.set(k, typeof v === "string" ? v : JSON.stringify(v)));
  params.set("hash", sign(params, botToken));
  return params.toString();
}

module.exports = { verifyWebAppInitData, buildInitData, MAX_AGE_SEC };
