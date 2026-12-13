import { useEffect, useMemo, useState } from 'react';
import { LuChevronLeft, LuChevronRight, LuSunrise, LuSun, LuMoon } from 'react-icons/lu';
import { fetchFreeBusy } from '../firebase/calendar';
import { DURATIONS, addDays, allDayOn, busyOn, dayChip, dayLoad, startTimes, tashkentNow, toMin } from '../utils/availability';

const WEEKS_AHEAD = 8;
const asDate = (d) => new Date(`${d}T00:00:00Z`);
const fmt = (d, opts) => asDate(d).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });
/** "15–21 Dec", or "29 Dec – 4 Jan" across months. */
const weekLabel = (from, to) => (fmt(from, { month: 'short' }) === fmt(to, { month: 'short' })
  ? `${fmt(from, { day: 'numeric' })}–${fmt(to, { day: 'numeric', month: 'short' })}`
  : `${fmt(from, { day: 'numeric', month: 'short' })} – ${fmt(to, { day: 'numeric', month: 'short' })}`);
const lengthLabel = (d) => (d < 60 ? `${d} min` : `${d / 60} h${d % 60 ? ` ${d % 60} min` : ''}`);
const PARTS = [
  { label: 'Morning', icon: LuSunrise, until: 12 * 60 },
  { label: 'Afternoon', icon: LuSun, until: 17 * 60 },
  { label: 'Evening', icon: LuMoon, until: 24 * 60 },
];

/**
 * Pick a meeting time from when people are free. Asks the server (freeBusy)
 * for `people`'s busy time — times only, never what — a week at a time, and
 * offers 08:00–22:00 start times, by morning / afternoon / evening; busy ones
 * can't be picked.
 *   people     account ids (uid || id) whose calendars count
 *   who        "Bek" — for "Checking when Bek is free"
 *   busyText   who the faded times are busy for (default: "Faded times: Bek isn’t free.")
 *   selected   [{ date, startTime, endTime }]
 *   onToggle   (slot) => void — pick or un-pick
 *   max        how many may be picked (3 for a request, 1 for a meeting)
 *   skipMeeting the meeting being edited — its own time isn't busy
 */
export default function AvailabilityPicker({ people = [], who = 'them', busyText, selected = [], onToggle, max = 1, defaultDuration = 60, skipMeeting = null }) {
  const now = tashkentNow();
  const today = now.date;
  const [week, setWeek] = useState(0);
  const [duration, setDuration] = useState(defaultDuration);
  // Late in the evening there's nothing left today: start on tomorrow.
  const firstDay = (from) => (startTimes({ date: from, duration, now }).length ? from : addDays(from, 1));
  const [day, setDay] = useState(() => firstDay(today));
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
  const times = startTimes({ busy, date: shownDay, duration, now });
  const allDay = result ? allDayOn(result, shownDay) : [];
  const isPicked = (t) => selected.some((s) => s.date === shownDay && s.startTime === t.start);
  const full = selected.length >= max;
  const freeCount = times.filter((t) => t.free).length;

  const moveWeek = (n) => { const w = week + n; setWeek(w); setDay(w === 0 ? firstDay(today) : addDays(today, w * 7)); };

  return (
    <div className="avail">
      <div className="avail-head">
        <div className="avail-weeknav">
          <button type="button" className="card-action-btn" aria-label="Earlier week" disabled={week === 0} onClick={() => moveWeek(-1)}><LuChevronLeft size={16} /></button>
          <span className="avail-week">{weekLabel(days[0], days[6])}</span>
          <button type="button" className="card-action-btn" aria-label="Later week" disabled={week >= WEEKS_AHEAD} onClick={() => moveWeek(1)}><LuChevronRight size={16} /></button>
        </div>
        <label className="avail-length">
          <span>Length</span>
          <select className="form-select" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
            {DURATIONS.map((d) => <option key={d} value={d}>{lengthLabel(d)}</option>)}
          </select>
        </label>
      </div>

      <div className="avail-days" role="group" aria-label="Day">
        {days.map((d) => {
          const open = startTimes({ busy: result ? busyOn(result, d) : [], date: d, duration, now });
          const none = open.length === 0;
          const freeShare = none ? 0 : (result ? 1 - dayLoad(busyOn(result, d)) : 1);
          const name = d === today ? 'Today' : fmt(d, { weekday: 'short' });
          return (
            <button key={d} type="button" className={`avail-day${d === shownDay ? ' is-on' : ''}${none ? ' is-past' : ''}`}
              aria-pressed={d === shownDay} onClick={() => setDay(d)}>
              <span className="avail-day-name">{name}</span>{' '}
              <span className="avail-day-num">{fmt(d, { day: 'numeric' })}</span>
              <span className="avail-bar" aria-hidden="true"><span style={{ width: `${Math.round(freeShare * 100)}%` }} /></span>
            </button>
          );
        })}
      </div>

      {!result ? (
        <p className="ui-row-sub avail-status" role="status">Checking when {who} is free…</p>
      ) : (
        <>
          {failed && <p className="ui-field-error" role="alert">Couldn’t load the calendar — every time is shown as free.</p>}
          {allDay.length > 0 && <p className="avail-note">Something is on all day (no time set) — check before you pick.</p>}
          <div className="avail-times" role="group" aria-label={`Start times on ${dayChip(shownDay, today)}`}>
            {times.length === 0 && <p className="ui-empty avail-empty">No times left on this day — pick another.</p>}
            {times.length > 0 && freeCount === 0 && <p className="avail-note">Nobody’s free for {lengthLabel(duration)} on this day.</p>}
            {PARTS.map((part, i) => {
              const lo = i === 0 ? 0 : PARTS[i - 1].until;
              const list = times.filter((t) => { const m = toMin(t.start); return m >= lo && m < part.until; });
              if (!list.length) return null;
              const Icon = part.icon;
              return (
                <div key={part.label} className="avail-part">
                  <div className="avail-part-label"><Icon aria-hidden="true" /> {part.label}</div>
                  <div className="avail-slots">
                    {list.map((t) => {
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
                  </div>
                </div>
              );
            })}
          </div>
          {full && max > 1 && <p className="avail-note">You’ve picked {max} times — tap one to remove it, then pick another.</p>}
          <p className="avail-legend">
            <span className="avail-key" aria-hidden="true" /> {busyText || `Faded times: ${who} isn’t free.`} You only see when, never what.
          </p>
        </>
      )}
    </div>
  );
}
