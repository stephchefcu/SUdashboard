// How and when a message reaches someone. Pure; unit-tested in delivery.test.js.
// - Quiet hours: nothing between 22:00 and 08:00 Tashkent. Messages that come
//   in then are held (tgHeld) and arrive at 08:00 as one "While you were away"
//   message; ones with their own buttons (approvals, Done) arrive as they were.
// - The dashboard link becomes a button: "📱 Open", which in a private chat
//   opens the page inside Telegram already signed in (the Mini App, /tg).

const { t } = require("./i18n");

const TZ_MS = 5 * 3600e3; // Tashkent, UTC+5, no daylight saving
const QUIET_FROM = 22;
const QUIET_TO = 8;

const hourIn = (ms) => new Date(ms + TZ_MS).getUTCHours();
const isQuiet = (nowMs) => { const h = hourIn(nowMs); return h >= QUIET_FROM || h < QUIET_TO; };

/** The next 08:00 Tashkent (today's if it's before 08:00). */
function nextMorning(nowMs) {
  const local = new Date(nowMs + TZ_MS);
  const day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), QUIET_TO) - TZ_MS;
  return day > nowMs ? day : day + 864e5;
}

/**
 * A reminder about something that starts at startMs: wait for the morning? Only
 * when it's quiet now and the thing itself is after 08:00. Something at 07:00
 * is still announced at night — whoever set it up expects people awake.
 */
const waitForMorning = (nowMs, startMs) => isQuiet(nowMs) && !(startMs < nextMorning(nowMs));

const FOOTER_RE = /\n*🔗 <b>Open in dashboard<\/b>\n(\S+)\s*$/;
const isPrivate = (chatId) => Number(chatId) > 0;

/** "📱 Open": the Mini App in a private chat (signed in), a plain link in a group. */
function openButton(lang, siteUrl, route, chatId) {
  const text = t(lang, "btn.open");
  if (!isPrivate(chatId)) return { text, url: `${siteUrl}${route}` };
  return { text, web_app: { url: `${siteUrl}/tg${route && route !== "/app" ? `?to=${encodeURIComponent(route)}` : ""}` } };
}

/** The route a footer link points at, or null. */
function footerRoute(text, siteUrl) {
  const m = FOOTER_RE.exec(String(text || ""));
  return m && m[1].startsWith(siteUrl) ? (m[1].slice(siteUrl.length) || "/app") : null;
}

/** Swap the text's "🔗 Open in dashboard <link>" ending for an Open button (last row). */
function footerToButton(text, markup, chatId, siteUrl, lang = "en") {
  const route = footerRoute(text, siteUrl);
  if (route == null) return { text, markup };
  const rows = ((markup && markup.inline_keyboard) || []).filter((r) => r && r.length);
  return {
    text: String(text).replace(FOOTER_RE, ""),
    markup: { inline_keyboard: [...rows, [openButton(lang, siteUrl, route, chatId)]] },
  };
}

/** Does this keyboard have buttons that DO something (not just links)? Such messages are never merged into a summary. */
const hasActions = (markup) => !!(markup && (markup.inline_keyboard || []).some((r) => (r || []).some((b) => b && b.callback_data)));

const stripTags = (s) => String(s || "").replace(/<[^>]*>/g, "");
const clip = (s, n) => { const x = String(s || "").trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };

/**
 * Add a message to someone's held list. A message about the same thing (key)
 * replaces the older one, so a night of edits arrives once.
 */
function holdItem(items, item, max = 40) {
  const list = (items || []).filter((x) => !item.key || x.key !== item.key);
  return [...list, item].slice(-max);
}

/**
 * The morning delivery of held messages: the ones with action buttons go
 * as they were (`single`); the rest become one "While you were away" summary
 * (one line each, an Open button for the first few). One left = sent as is.
 */
function overnight(lang, items, siteUrl, chatId) {
  const single = items.filter((x) => hasActions(x.markup));
  const rest = items.filter((x) => !hasActions(x.markup));
  if (rest.length <= 1) return { single: [...single, ...rest], summary: null };
  const SHOW = 8;
  const lines = [t(lang, "o.head"), ""];
  rest.slice(0, SHOW).forEach((x) => lines.push(`• ${String(x.text || "").split("\n")[0]}`));
  if (rest.length > SHOW) lines.push(t(lang, "o.more", { n: rest.length - SHOW }));
  const buttons = rest.map((x) => ({ x, route: footerRoute(x.text, siteUrl) })).filter((y) => y.route).slice(0, 5)
    .map(({ x, route }) => [{ ...openButton(lang, siteUrl, route, chatId), text: `📱 ${clip(stripTags(String(x.text).split("\n")[0]).replace(/^\S+\s/, ""), 40)}` }]);
  return { single, summary: { text: lines.join("\n"), markup: buttons.length ? { inline_keyboard: buttons } : undefined } };
}

/**
 * Does Telegram's refusal mean this person can't get the bot's messages any
 * more — they blocked it, deleted their account, or the chat is gone? Then the
 * member shouldn't look "connected". Private chats only (positive ids): a group
 * the bot left is handled by its my_chat_member update. A wrong token or a
 * network error is none of these.
 */
function chatGone(status, description, chatId) {
  if (!(Number(chatId) > 0)) return false;
  const d = String(description || "").toLowerCase();
  if (status === 403) return /blocked by the user|user is deactivated|can't initiate conversation/.test(d);
  if (status === 400) return /chat not found/.test(d);
  return false;
}

module.exports = { chatGone, isQuiet, nextMorning, waitForMorning, openButton, footerRoute, footerToButton, hasActions, holdItem, overnight, FOOTER_RE };
