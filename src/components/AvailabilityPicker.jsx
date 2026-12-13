import { useEffect, useMemo, useState } from 'react';
import { LuChevronLeft, LuChevronRight } from 'react-icons/lu';
import { fetchFreeBusy } from '../firebase/calendar';
import { DURATIONS, addDays, allDayOn, busyOn, dayChip, dayLoad, startTimes, tashkentNow } from '../utils/availability';

const WEEKS_AHEAD = 8;

/**
 * Pick a meeting time from when people are free. Asks the server (freeBusy)
 * for `people`'s busy time — times only, never what — a week at a time, and
 * offers 08:00–22:00 start times; busy ones can't be picked.
 *   people     account ids (uid || id) whose calendars count
 *   who        "Bek" — for "Checking when Bek is free"
 *   busyText   the note under the times (default: "Grey times: Bek isn’t free.")
 *   selected   [{ date, startTime, endTime }]
 *   onToggle   (slot) => void — pick or un-pick
 *   max        how many may be picked (3 for a request, 1 for a meeting)
 *   skipMeeting the meeting being edited — its own time isn't busy
 */
export default function AvailabilityPicker({ people = [], who = 'them', busyText, selected = [], onToggle, max = 1, defaultDuration = 60, skipMeeting = null }) {
  const today = tashkentNow().date;
  const [week, setWeek] = useState(0);
  const [day, setDay] = useState(today);
  const [duration, setDuration] = useState(defaultDuration);
  const [cache, setCache] = useState({});
  const [failed, setFailed] = useState(false);
  const from = addDays(today, week * 7);
  const key = `${people.join(',')}|${from}|${skipMeeting || ''}`;
  const result = cache[key];

  useEffect(() => {
    if (!people.length || cache[key]) return undefined;
    let live = true;
    setFailed(false);
    fetchFreeBusy(people, from, 7, skipMeeting)
      .then((r) => { if (live) setCache((c) => ({ ...c, [key]: r })); })
      .catch(() => { if (live) { setFailed(true); setCache((c) => ({ ...c, [key]: { people: {} } })); } });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(from, i)), [from]);
  const shownDay = days.includes(day) ? day : days[0];
  const busy = result ? busyOn(result, shownDay) : [];
  const times = startTimes({ busy, date: shownDay, duration });
  const allDay = result ? allDayOn(result, shownDay) : [];
  const isPicked = (t) => selected.some((s) => s.date === shownDay && s.startTime === t.start);
  const full = selected.length >= max;

  const moveWeek = (n) => { setWeek((w) => w + n); setDay(addDays(today, (week + n) * 7)); };

  return (
    <div className="avail">
      <div className="avail-head">
        <label className="avail-length">
          <span className="form-label" style={{ margin: 0 }}>Length</span>
          <select className="form-select" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
            {DURATIONS.map((d) => <option key={d} value={d}>{d < 60 ? `${d} min` : `${d / 60} h${d % 60 ? ` ${d % 60} min` : ''}`}</option>)}
          </select>
        </label>
        <div className="avail-weeknav">
          <button type="button" className="card-action-btn" aria-label="Earlier week" disabled={week === 0} onClick={() => moveWeek(-1)}><LuChevronLeft size={16} /></button>
          <span className="ui-row-sub">{week === 0 ? 'This week' : `From ${dayChip(from, today)}`}</span>
          <button type="button" className="card-action-btn" aria-label="Later week" disabled={week >= WEEKS_AHEAD} onClick={() => moveWeek(1)}><LuChevronRight size={16} /></button>
        </div>
      </div>

      <div className="avail-days" role="group" aria-label="Day">
        {days.map((d) => {
          const load = result ? dayLoad(busyOn(result, d)) : 0;
          return (
            <button key={d} type="button" className={`avail-day${d === shownDay ? ' is-on' : ''}`} aria-pressed={d === shownDay} onClick={() => setDay(d)}>
              <span>{dayChip(d, today)}</span>
              <span className="avail-bar" aria-hidden="true"><span style={{ width: `${Math.round(load * 100)}%` }} /></span>
            </button>
          );
        })}
      </div>

      {!result ? (
        <p className="ui-row-sub" role="status">Checking when {who} is free…</p>
      ) : (
        <>
          {failed && <p className="ui-field-error" role="alert">Couldn’t load the calendar — every time is shown as free.</p>}
          {allDay.length > 0 && <p className="ui-row-sub">Something is on all day (no time set) — check before you pick.</p>}
          <div className="avail-times" role="group" aria-label={`Start times on ${dayChip(shownDay, today)}`}>
            {times.map((t) => {
              const picked = isPicked(t);
              return (
                <button key={t.start} type="button" disabled={!t.free && !picked}
                  className={`avail-time${picked ? ' is-picked' : ''}${t.free ? '' : ' is-busy'}`}
                  aria-pressed={picked} aria-label={t.free ? `${t.start} to ${t.end}` : `${t.start}, busy`}
                  onClick={() => {
                    if (!picked && full && max > 1) return;
                    onToggle?.({ date: shownDay, startTime: t.start, endTime: t.end });
                  }}>
                  {t.start}
                </button>
              );
            })}
            {times.length === 0 && <p className="ui-empty">No times left on this day.</p>}
          </div>
          {full && max > 1 && <p className="ui-row-sub">You’ve picked {max} times — tap one to remove it, then pick another.</p>}
          <p className="ui-row-sub">{busyText || `Grey times: ${who} isn’t free.`} You only see when, never what.</p>
        </>
      )}
    </div>
  );
}
