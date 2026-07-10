import { useState, useMemo } from 'react';
import { LuSend, LuX } from 'react-icons/lu';
import { useData } from '../context/DataContext';

// Prompts approved members who haven't linked Telegram to do so — since
// reminders and the weekly digest now go out over the bot (email is reserved
// for account approval), an unlinked member would otherwise receive nothing.
// Dismissing snoozes it for a week (per user) rather than hiding it forever.
const SNOOZE_KEY = (id) => `tgNudgeSnooze:${id}`;
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

export default function TelegramNudge() {
  const { currentUser, connectTelegram } = useData();
  const linked = !!currentUser?.telegramChatId;

  // Recompute the snooze against the *current* user id. A one-time useState
  // initializer could run before currentUser is ready (it depends on the async
  // members snapshot) and read the wrong key, wrongly re-showing a nudge the
  // member had already dismissed.
  const snoozed = useMemo(() => {
    if (!currentUser?.id) return false;
    try { return Date.now() < Number(localStorage.getItem(SNOOZE_KEY(currentUser.id)) || 0); }
    catch { return false; }
  }, [currentUser?.id]);

  const [dismissedThisSession, setDismissedThisSession] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  if (!currentUser || linked || snoozed || dismissedThisSession) return null;

  const snooze = () => {
    try { localStorage.setItem(SNOOZE_KEY(currentUser.id), String(Date.now() + SNOOZE_MS)); } catch { /* ignore */ }
    setDismissedThisSession(true);
  };

  const connect = async () => {
    setMsg('');
    setBusy(true);
    try {
      const url = await connectTelegram();
      window.open(url, '_blank', 'noopener');
      setMsg('Opening Telegram… tap START in the chat to finish linking.');
    } catch (err) {
      setMsg(err.message || 'Could not start Telegram linking.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tg-nudge" role="region" aria-label="Link Telegram">
      <div className="tg-nudge-icon"><LuSend /></div>
      <div className="tg-nudge-body">
        <div className="tg-nudge-title">Get reminders &amp; your weekly digest on Telegram</div>
        <div className="tg-nudge-text">
          {msg || 'Link Telegram to receive meeting reminders, event updates, and your Monday week-ahead summary. (Email is only used for account approval.)'}
        </div>
      </div>
      <button type="button" className="tg-nudge-cta" onClick={connect} disabled={busy}>
        {busy ? 'Connecting…' : 'Connect Telegram'}
      </button>
      <button type="button" className="tg-nudge-dismiss" onClick={snooze} title="Dismiss for a week" aria-label="Dismiss">
        <LuX />
      </button>
    </div>
  );
}
