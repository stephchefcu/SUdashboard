# Telegram Notifications — Setup

Per-member direct messages. Each member links their Telegram once (Profile →
**Connect Telegram**), then receives targeted DMs for everything that happens.

## 1. Create the bot
1. In Telegram, message **@BotFather** → `/newbot` → follow prompts.
2. Note the **bot token** (e.g. `123456:ABC-DEF...`) and the **bot username**
   (e.g. `StudentUnionSU_bot`).

## 2. Set the secrets (Secret Manager)
From the project root:
```bash
firebase functions:secrets:set TELEGRAM_BOT_TOKEN      # paste the BotFather token
firebase functions:secrets:set TELEGRAM_WEBHOOK_SECRET # any random string, e.g. `openssl rand -hex 16`
```

## 3. Set the public bot username for the web app
In `.env` (not committed):
```
VITE_TELEGRAM_BOT_USERNAME=StudentUnionSU_bot
```
Then rebuild + redeploy hosting so the "Connect Telegram" button knows the bot.

## 4. Deploy the functions
```bash
firebase deploy --only functions
```
After deploy, copy the **telegramWebhook** URL from the output
(looks like `https://telegramwebhook-XXXX-uc.a.run.app` or
`https://us-central1-<project>.cloudfunctions.net/telegramWebhook`).

## 5. Register the webhook with Telegram
Replace `<TOKEN>`, `<WEBHOOK_URL>`, `<WEBHOOK_SECRET>`:
```bash
curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<WEBHOOK_URL>&secret_token=<WEBHOOK_SECRET>"
```
You should get `{"ok":true,...}`.

## 6. Try it
- Open the dashboard → your profile → **Connect Telegram** → tap **START** in the
  chat. You should get a "✅ Connected" message.
- Have someone create/propose something — you'll receive the DM.
- Send `/stop` to the bot to unsubscribe.

## Notes
- The bot can only DM members who have linked (Telegram limitation) — that's why
  the one-time linking step exists.
- The actor who performs an action is never notified about their own action.
- Automatic progress recalculation (task drags) is intentionally silent to avoid
  spam; explicit status changes/edits do notify.
