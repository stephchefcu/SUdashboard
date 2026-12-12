import { useEffect, useState } from 'react';
import { LuCalendarPlus, LuCopy, LuRefreshCw } from 'react-icons/lu';
import { CardHeader } from '../ui';
import { useNotify } from '../../context/NotificationContext';
import { fetchCalendarLink } from '../../firebase/calendar';

const when = (ms) => (ms ? new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null);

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
      <CardHeader icon={LuCalendarPlus} subtitle="Your SU meetings and events in the calendar on your phone. It updates by itself, about every hour. Only you have this link — don’t share it.">
        Your calendar
      </CardHeader>
      {busy && !link && <p className="ui-card-subtitle">Getting your link…</p>}
      {failed && !link && <p className="ui-card-subtitle">Couldn’t load your calendar link. Reload the page to try again.</p>}
      {link && (
        <>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '14px' }}>
            <a className="btn-primary" href={link.webcal} style={{ textDecoration: 'none' }}>Add to Apple Calendar</a>
            <button type="button" className="btn-secondary" onClick={copy}><LuCopy aria-hidden="true" /> Copy link</button>
            <button type="button" className="ui-pill-btn" onClick={reset} disabled={busy}><LuRefreshCw aria-hidden="true" /> New link</button>
          </div>
          <input className="form-input" readOnly value={link.url} aria-label="Your calendar link" onFocus={(e) => e.target.select()}
            style={{ width: '100%', fontSize: '0.8rem', marginBottom: '12px' }} />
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
