import { useEffect, useState } from 'react';
import { LuBellRing } from 'react-icons/lu';
import { useSession } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { pushSupported, pushReminderOn, enablePushReminder, disablePushReminder } from '../firebase/push';

/**
 * For a member who hasn't connected Telegram: "Remind me in this browser".
 * The browser then gets at most three notifications, all saying "connect
 * Telegram", and none once they have (functions/pushNudge.js). Shows nothing
 * where the browser can't do web pushes, or once Telegram is connected.
 * `compact`: one line under the Getting started step.
 */
export default function TelegramReminder({ compact = false }) {
  const { currentUser } = useSession();
  const { notify } = useNotify();
  const uid = currentUser?.id;
  const linked = !!currentUser?.telegramChatId;
  const [state, setState] = useState('unknown'); // unknown | unsupported | off | on
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!uid || linked) return undefined;
    let live = true;
    (async () => {
      const ok = await pushSupported();
      const on = ok && await pushReminderOn(uid);
      if (live) setState(!ok ? 'unsupported' : on ? 'on' : 'off');
    })();
    return () => { live = false; };
  }, [uid, linked]);

  if (!uid || linked || state === 'unknown' || state === 'unsupported') return null;

  const turnOn = async () => {
    setBusy(true);
    try {
      await enablePushReminder(uid);
      setState('on');
      notify('Done — this browser will remind you to connect Telegram.', 'success');
    } catch (err) {
      notify(err?.message || 'Couldn’t set up the reminder.', 'error');
    } finally {
      setBusy(false);
    }
  };
  const turnOff = async () => {
    setBusy(true);
    try {
      await disablePushReminder(uid);
      setState('off');
    } catch (err) {
      notify(err?.message || 'Couldn’t stop the reminder.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={compact ? 'ui-tg-reminder is-compact' : 'ui-tg-reminder'} role="group" aria-label="Telegram reminder">
      <LuBellRing aria-hidden="true" className="ui-tg-reminder-icon" />
      {state === 'on' ? (
        <>
          <span className="ui-tg-reminder-text">This browser will remind you to connect Telegram — three reminders at most.</span>
          <button type="button" className="ui-link" onClick={turnOff} disabled={busy}>{busy ? 'Stopping…' : 'Stop reminders'}</button>
        </>
      ) : (
        <>
          <span className="ui-tg-reminder-text">Not now? Get a browser notification to connect it later.</span>
          <button type="button" className="ui-pill-btn" onClick={turnOn} disabled={busy}>{busy ? 'Setting up…' : 'Remind me in this browser'}</button>
        </>
      )}
    </div>
  );
}
