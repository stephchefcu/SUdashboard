import { LuCalendarPlus, LuDownload } from 'react-icons/lu';
import { calendarEntry, googleCalendarUrl, icsText, icsFileName } from '../utils/calendar';
import { itemRoute } from '../utils/telegramMessage';
import { usePeople } from '../context/DataContext';
import { externalCalendarsOn } from '../utils/permissions';

/**
 * "Add to calendar" in an event's or a meeting's details: Google Calendar (a
 * link) or an .ics file for Apple Calendar, Outlook and phone calendars.
 * Nothing shows for an undated, cancelled or denied item, nor while outside
 * calendars are switched off (Settings → Workflow → Calendars).
 */
export default function AddToCalendar({ kind, item }) {
  const { settings } = usePeople();
  const url = typeof window !== 'undefined' ? `${window.location.origin}${itemRoute(kind, item?.id)}` : '';
  const entry = calendarEntry(kind, item, url);
  if (!entry || !externalCalendarsOn(settings)) return null;

  const download = () => {
    const blob = new Blob([icsText(entry)], { type: 'text/calendar;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = icsFileName(entry);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  return (
    <div className="ui-add-calendar" role="group" aria-label="Add to calendar">
      <span className="form-label" style={{ margin: 0 }}>Add to calendar</span>
      <a className="ui-pill-btn" href={googleCalendarUrl(entry)} target="_blank" rel="noopener noreferrer">
        <LuCalendarPlus aria-hidden="true" /> Google Calendar
      </a>
      <button type="button" className="ui-pill-btn" onClick={download} title="For Apple Calendar, Outlook and phone calendars">
        <LuDownload aria-hidden="true" /> Apple / Outlook (.ics)
      </button>
    </div>
  );
}
