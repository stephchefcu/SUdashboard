import { useState } from 'react';
import { LuCalendarDays } from 'react-icons/lu';
import { usePeople, useActions } from '../../context/DataContext';
import { useNotify } from '../../context/NotificationContext';
import { CardHeader } from '../ui';
import { externalCalendarsOn } from '../../utils/permissions';

/**
 * Settings → Calendars (settings/calendars.external, missing = off): the
 * outside-calendar features — Connect Google Calendar and the private
 * subscribe link on members' profiles, and "Add to calendar" on events and
 * meetings. Nothing is removed when it's off: the functions stay deployed and
 * idle, connections and links are kept, so turning it on works at once.
 * The free-time picker uses SU meetings and events and works either way.
 */
export default function CalendarsCard() {
  const { settings = {} } = usePeople();
  const { saveSetting } = useActions();
  const { notify } = useNotify();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null); // shown at once, before the save comes back
  const on = pending ?? externalCalendarsOn(settings);

  const toggle = async (next) => {
    setBusy(true);
    setPending(next);
    try {
      await saveSetting('calendars', { external: next });
      notify(next ? 'Outside calendars are on.' : 'Outside calendars are off.', 'success');
    } catch (err) {
      console.error(err);
      notify('Could not save the setting.', 'error');
    } finally {
      setPending(null);
      setBusy(false);
    }
  };

  return (
    <div className="ui-card ui-card-lg" id="calendars-card" style={{ display: 'flex', flexDirection: 'column' }}>
      <CardHeader icon={LuCalendarDays} subtitle="Members' own calendar apps">Calendars</CardHeader>
      <label style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 14px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', cursor: 'pointer' }}>
        <input type="checkbox" checked={on} disabled={busy} onChange={(e) => toggle(e.target.checked)}
          aria-label="Outside calendars on" style={{ width: '18px', height: '18px', accentColor: 'var(--accent-start)' }} />
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: '0.9rem', fontWeight: 650, color: 'var(--text-primary)' }}>
            Outside calendars {on ? 'on' : 'off'}
          </span>
          <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Connect Google Calendar and the calendar link on profiles, and “Add to calendar” on events and meetings.
          </span>
        </span>
      </label>
      <p style={{ margin: '12px 0 0', fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
        Picking a free time always works — it uses SU meetings and events. While this is off nothing syncs and calendar
        links show an empty calendar; connections and links are kept, so turning it back on picks up where it left off.
      </p>
    </div>
  );
}
