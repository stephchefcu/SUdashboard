import { useEffect, useState } from 'react';
import { LuCalendarPlus, LuCopy, LuRefreshCw, LuLink } from 'react-icons/lu';
import { CardHeader } from '../ui';
import { useNotify } from '../../context/NotificationContext';
import { fetchCalendarLink, startGoogleCalendar, googleCalendarStatus, disconnectGoogleCalendar } from '../../firebase/calendar';

const when = (ms) => (ms ? new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null);

/**
 * Google Calendar: connect (Google's consent page, then /calendar/google),
 * see that it works, disconnect. Busy times count when people pick a time;
 * SU meetings go into a separate "Student Union" calendar.
 */
function GoogleCalendarConnect() {
  const { notify, confirm } = useNotify();
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    googleCalendarStatus().then((s) => { if (live) setStatus(s); }).catch(() => { if (live) setStatus({ connected: false, unknown: true }); });
    return () => { live = false; };
  }, []);

  const connect = async () => {
    setBusy(true);
    try { window.location.assign((await startGoogleCalendar()).url); }
    catch (e) { notify(e?.message || 'Couldn’t start. Try again.', 'error'); setBusy(false); }
  };
  const disconnect = async () => {
    if (!(await confirm({ title: 'Disconnect Google Calendar?', message: 'Your Google busy times stop counting, and the Student Union calendar is removed from your Google account.', confirmText: 'Disconnect', tone: 'danger' }))) return;
    setBusy(true);
    try { await disconnectGoogleCalendar(); setStatus({ connected: false }); notify('Google Calendar disconnected.', 'success'); }
    catch { notify('Couldn’t disconnect. Try again.', 'error'); }
    finally { setBusy(false); }
  };

  if (!status) return <p className="ui-card-subtitle">Checking Google Calendar…</p>;
  const broken = status.connected && status.error;
  return (
    <section className="ui-list-item" aria-label="Google Calendar" style={{ display: 'block', marginBottom: '16px' }}>
      <div className="ui-item-title" style={{ marginBottom: '4px' }}>Google Calendar</div>
      {!status.connected && (
        <>
          <p className="ui-card-subtitle" style={{ margin: '0 0 10px' }}>Connect it so your classes and other plans count as busy when someone picks a meeting time with you — they see only when, never what. Your SU meetings and events also go into a separate “Student Union” calendar there.</p>
          <button type="button" className="btn-primary" onClick={connect} disabled={busy}>Connect Google Calendar</button>
        </>
      )}
      {status.connected && !broken && (
        <>
          <p className="ui-card-subtitle" style={{ margin: '0 0 10px' }}>
            Connected{status.since ? ` since ${when(status.since)}` : ''}. Your Google busy times count when people pick a time.
            {status.canWrite ? ' Your SU meetings and events are in the “Student Union” calendar in Google (updated every 15 minutes).' : ' You didn’t allow the Student Union calendar, so nothing is added to Google.'}
            {status.canWrite && ' You don’t need the link below in Google as well.'}
          </p>
          <button type="button" className="ui-pill-btn" onClick={disconnect} disabled={busy}>Disconnect</button>
        </>
      )}
      {broken && (
        <>
          <p className="ui-field-error" role="alert" style={{ margin: '0 0 10px' }}>Google stopped this connection (it was removed in your Google account, or your password changed). Connect again to keep it working.</p>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="btn-primary" onClick={connect} disabled={busy}>Connect again</button>
            <button type="button" className="ui-pill-btn" onClick={disconnect} disabled={busy}>Disconnect</button>
          </div>
        </>
      )}
    </section>
  );
}

/**
 * Your own profile: a private link your phone's calendar subscribes to, so your
 * SU meetings and events show up there (Apple Calendar, Google Calendar, Outlook).
 * The link is the only key — "New link" stops the old one at once.
 */
export default function CalendarFeedCard() {
  const { notify, confirm } = useNotify();
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetchCalendarLink()
      .then((r) => { if (live) setLink(r); })
      .catch(() => { if (live) setFailed(true); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, []);

  const copy = async () => {
    try { await navigator.clipboard.writeText(link.url); notify('Calendar link copied.', 'success'); }
    catch { window.prompt('Your calendar link:', link.url); }
  };

  const reset = async () => {
    if (!(await confirm({ title: 'Make a new link?', message: 'Calendars using the old link stop updating until you add the new one.', confirmText: 'New link' }))) return;
    setBusy(true);
    try { setLink(await fetchCalendarLink({ reset: true })); notify('New calendar link made. Add it to your calendar again.', 'success'); }
    catch { notify('Couldn’t make a new link. Try again.', 'error'); }
    finally { setBusy(false); }
  };

  return (
    <div className="ui-card ui-card-lg" id="calendar-feed" style={{ marginTop: '24px' }}>
      <CardHeader icon={LuCalendarPlus} subtitle="Your SU meetings and events in the calendar you already use, and your busy times when people pick a meeting time.">
        Your calendar
      </CardHeader>
      <GoogleCalendarConnect />
      <div className="ui-item-title" style={{ margin: '4px 0 8px', display: 'flex', alignItems: 'center', gap: '6px' }}><LuLink aria-hidden="true" /> Or subscribe with a link</div>
      {busy && !link && <p className="ui-card-subtitle">Getting your link…</p>}
      {failed && !link && <p className="ui-card-subtitle">Couldn’t load your calendar link. Reload the page to try again.</p>}
      {link && (
        <>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '14px' }}>
            <a className="btn-secondary" href={link.webcal} style={{ textDecoration: 'none' }}>Add to Apple Calendar</a>
            <button type="button" className="btn-secondary" onClick={copy}><LuCopy aria-hidden="true" /> Copy link</button>
            <button type="button" className="ui-pill-btn" onClick={reset} disabled={busy}><LuRefreshCw aria-hidden="true" /> New link</button>
          </div>
          <input className="form-input" readOnly value={link.url} aria-label="Your calendar link" onFocus={(e) => e.target.select()}
            style={{ width: '100%', fontSize: '0.8rem', marginBottom: '12px' }} />
          <p className="ui-card-subtitle" style={{ margin: '0 0 8px' }}>It updates by itself, about every hour. Only you have this link — don’t share it.</p>
          <ul className="ui-card-subtitle" style={{ margin: 0, paddingLeft: '18px', lineHeight: 1.6 }}>
            <li><strong>iPhone / Mac:</strong> tap “Add to Apple Calendar”.</li>
            <li><strong>Google Calendar:</strong> on a computer, Other calendars → + → From URL, paste the link.</li>
            <li><strong>Outlook:</strong> Add calendar → Subscribe from web, paste the link.</li>
          </ul>
          <p className="ui-card-subtitle" style={{ marginTop: '10px', marginBottom: 0 }}>
            {link.lastFetchedAt ? `Last checked by a calendar app: ${when(link.lastFetchedAt)}.` : 'No calendar app has used this link yet.'}
          </p>
        </>
      )}
    </div>
  );
}
