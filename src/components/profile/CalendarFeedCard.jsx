import { useEffect, useState } from 'react';
import { LuCalendarPlus, LuCopy, LuRefreshCw, LuChevronDown, LuCheck } from 'react-icons/lu';
import { FcGoogle } from 'react-icons/fc';
import { FaApple } from 'react-icons/fa';
import { CardHeader, Badge } from '../ui';
import { useNotify } from '../../context/NotificationContext';
import { usePeople } from '../../context/DataContext';
import { externalCalendarsOn } from '../../utils/permissions';
import { fetchCalendarLink, startGoogleCalendar, googleCalendarStatus, disconnectGoogleCalendar } from '../../firebase/calendar';

const when = (ms) => (ms ? new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null);

/** One option of the card: a logo, a title (+ a status badge), then its body. */
function Option({ label, logo, title, badge, children }) {
  return (
    <section className="cal-option" aria-label={label}>
      <div className="cal-option-head">
        <span className="cal-option-logo" aria-hidden="true">{logo}</span>
        <span className="ui-item-title">{title}</span>
        {badge}
      </div>
      {children}
    </section>
  );
}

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

  const broken = status?.connected && status.error;
  const badge = !status ? null
    : broken ? <Badge tone="danger">Needs you</Badge>
      : status.connected ? <Badge tone="success"><LuCheck aria-hidden="true" /> Connected</Badge> : null;

  return (
    <Option label="Google Calendar" logo={<FcGoogle />} title="Google Calendar" badge={badge}>
      {!status && <p className="ui-card-subtitle">Checking…</p>}
      {status && !status.connected && (
        <>
          <ul className="cal-points">
            <li>Your SU meetings and events appear in a “Student Union” calendar.</li>
            <li>Your classes and plans count as busy when someone picks a time with you — they see only when, never what.</li>
          </ul>
          <div className="cal-actions">
            <button type="button" className="btn-primary" onClick={connect} disabled={busy}>Connect Google Calendar</button>
          </div>
        </>
      )}
      {status?.connected && !broken && (
        <>
          <p className="ui-card-subtitle">
            Connected{status.since ? ` since ${when(status.since)}` : ''}.{' '}
            {status.canWrite
              ? 'Your SU plans are in the “Student Union” calendar and update as soon as they change.'
              : 'Your busy times count, but you didn’t allow the Student Union calendar.'}
          </p>
          <div className="cal-actions">
            <button type="button" className="ui-pill-btn" onClick={disconnect} disabled={busy}>Disconnect</button>
          </div>
        </>
      )}
      {broken && (
        <>
          <p className="ui-field-error" role="alert">Google stopped this connection (it was removed in your Google account, or your password changed). Connect again to keep it working.</p>
          <div className="cal-actions">
            <button type="button" className="btn-primary" onClick={connect} disabled={busy}>Connect again</button>
            <button type="button" className="ui-pill-btn" onClick={disconnect} disabled={busy}>Disconnect</button>
          </div>
        </>
      )}
    </Option>
  );
}

/**
 * The subscribe link: Apple Calendar in one tap; Outlook and others paste it.
 * The link is the only key — "New link" stops the old one at once.
 */
function SubscribeLink() {
  const { notify, confirm } = useNotify();
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);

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
    <Option label="Apple Calendar and others" logo={<FaApple />} title="Apple, Outlook and others">
      {busy && !link && <p className="ui-card-subtitle">Getting your link…</p>}
      {failed && !link && <p className="ui-card-subtitle">Couldn’t load your calendar link. Reload the page to try again.</p>}
      {link && (
        <>
          <ul className="cal-points">
            <li>Add your SU meetings and events once — they keep themselves up to date (about every hour).</li>
            <li>Only you have this link. Don’t share it.</li>
          </ul>
          <div className="cal-actions">
            <a className="btn-primary" href={link.webcal}>Add to Apple Calendar</a>
            <button type="button" className="btn-secondary" onClick={copy}><LuCopy aria-hidden="true" /> Copy link</button>
          </div>
          <button type="button" className="ui-link cal-more-toggle" aria-expanded={more} onClick={() => setMore((m) => !m)}>
            Using Outlook or another app? <LuChevronDown aria-hidden="true" className={more ? 'is-open' : ''} />
          </button>
          {more && (
            <div className="cal-more">
              <ol>
                <li><strong>Outlook:</strong> Add calendar → Subscribe from web, paste the link.</li>
                <li><strong>Google Calendar without connecting:</strong> on a computer, Other calendars → + → From URL.</li>
              </ol>
              <input className="form-input" readOnly value={link.url} aria-label="Your calendar link" onFocus={(e) => e.target.select()} />
              <div className="cal-more-foot">
                <span className="ui-row-sub">{link.lastFetchedAt ? `Last checked by a calendar app: ${when(link.lastFetchedAt)}.` : 'No calendar app has used this link yet.'}</span>
                <button type="button" className="ui-pill-btn" onClick={reset} disabled={busy}><LuRefreshCw aria-hidden="true" /> New link</button>
              </div>
            </div>
          )}
        </>
      )}
    </Option>
  );
}

/**
 * Outside calendars switched off (Settings → Workflow → Calendars), but this
 * member connected Google earlier: say it's paused and let them disconnect.
 * Everyone else sees nothing.
 */
function PausedGoogle() {
  const { notify, confirm } = useNotify();
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    googleCalendarStatus().then((s) => { if (live) setConnected(!!s?.connected); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!connected) return null;

  const disconnect = async () => {
    if (!(await confirm({ title: 'Disconnect Google Calendar?', message: 'The Student Union calendar is removed from your Google account.', confirmText: 'Disconnect', tone: 'danger' }))) return;
    setBusy(true);
    try { await disconnectGoogleCalendar(); setConnected(false); notify('Google Calendar disconnected.', 'success'); }
    catch { notify('Couldn’t disconnect. Try again.', 'error'); }
    finally { setBusy(false); }
  };

  return (
    <div className="ui-card ui-card-lg" id="calendar-feed" style={{ marginTop: '24px' }}>
      <CardHeader icon={LuCalendarPlus} subtitle="Turned off for now by the Student Union admins.">
        Your calendar
      </CardHeader>
      <section className="cal-option" aria-label="Google Calendar">
        <p className="ui-card-subtitle">
          Your Google Calendar is still connected, but the “Student Union” calendar in it isn’t updated while this is off.
          It catches up when it’s turned back on — or disconnect it now.
        </p>
        <div className="cal-actions">
          <button type="button" className="ui-pill-btn" onClick={disconnect} disabled={busy}>Disconnect</button>
        </div>
      </section>
    </div>
  );
}

/** Your own profile: your SU plans in the calendar you already use. */
export default function CalendarFeedCard() {
  const { settings } = usePeople();
  if (!externalCalendarsOn(settings)) return <PausedGoogle />;
  return (
    <div className="ui-card ui-card-lg" id="calendar-feed" style={{ marginTop: '24px' }}>
      <CardHeader icon={LuCalendarPlus} subtitle="Your SU meetings and events, in the calendar app you already use.">
        Your calendar
      </CardHeader>
      <div className="cal-options">
        <GoogleCalendarConnect />
        <SubscribeLink />
      </div>
    </div>
  );
}
