import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LuCake, LuPartyPopper } from 'react-icons/lu';
import { Avatar, Badge } from './ui';
import { birthdaysInMonth, missingBirthdays, birthdayOn } from '../utils/birthdays';
import { joinedInMonth, yearsLabel } from '../utils/anniversaries';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const thisMonth = () => new Date(Date.now() + 5 * 3600e3).getUTCMonth() + 1; // Tashkent

/**
 * Team → Birthdays: everyone born in the chosen month (this month by
 * default), by day — day and month only, never the year or an age. The
 * "Joined SU" tab lists who joined in that month (any year), with how many
 * years this year marks. `members` is the Team page's filtered list
 * (department / search apply).
 */
export default function BirthdaysByMonth({ members = [] }) {
  const [month, setMonth] = useState(thisMonth);
  const [mode, setMode] = useState('birthdays'); // 'birthdays' | 'joined'
  const list = useMemo(() => birthdaysInMonth(members, month), [members, month]);
  const joined = useMemo(() => joinedInMonth(members, month), [members, month]);
  const missing = useMemo(() => missingBirthdays(members), [members]);
  const short = MONTHS[month - 1].slice(0, 3);

  return (
    <div className="ui-card" style={{ margin: '16px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <div className="view-toggle" style={{ display: 'inline-flex' }}>
            <button type="button" className={`view-toggle-btn ${mode === 'birthdays' ? 'active' : ''}`} onClick={() => setMode('birthdays')}><LuCake aria-hidden="true" /> Birthdays</button>
            <button type="button" className={`view-toggle-btn ${mode === 'joined' ? 'active' : ''}`} onClick={() => setMode('joined')}><LuPartyPopper aria-hidden="true" /> Joined SU</button>
          </div>
          <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            {mode === 'birthdays' ? 'Birthdays' : 'Joined'} in {MONTHS[month - 1]} <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>({mode === 'birthdays' ? list.length : joined.length})</span>
          </div>
        </div>
        <select className="form-select" value={month} onChange={(e) => setMonth(Number(e.target.value))} aria-label="Month" style={{ margin: 0, minWidth: '160px' }}>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
      </div>

      {mode === 'joined' ? (
        joined.length === 0 ? <div className="ui-empty">Nobody joined in {MONTHS[month - 1]}.</div> : joined.map(({ member, day, year, years }) => (
          <Link key={member.id} to={`/app/team/${member.id}`} className="ui-row hover-card-bg" style={{ textDecoration: 'none' }}>
            <Avatar member={member} size={36} />
            <span className="ui-row-main">
              <span className="ui-row-title">{member.name}</span>
              <span className="ui-row-sub">{member.department || 'No department'} · joined {day} {short} {year}</span>
            </span>
            {years > 0 ? <Badge tone="accent">{yearsLabel(years)}</Badge> : <Badge>New this year</Badge>}
          </Link>
        ))
      ) : list.length === 0 ? <div className="ui-empty">No birthdays in {MONTHS[month - 1]}.</div> : list.map(({ member, day }) => {
        const today = birthdayOn(member, Date.now()) && month === thisMonth();
        return (
          <Link key={member.id} to={`/app/team/${member.id}`} className="ui-row hover-card-bg" style={{ textDecoration: 'none' }}>
            <Avatar member={member} size={36} />
            <span className="ui-row-main">
              <span className="ui-row-title">{member.name}</span>
              <span className="ui-row-sub">{member.department || 'No department'}</span>
            </span>
            {today ? <Badge tone="accent">🎉 Today</Badge> : <Badge>{day} {short}</Badge>}
          </Link>
        );
      })}
      {mode === 'birthdays' && missing > 0 && (
        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '10px' }}>
          {missing} member{missing === 1 ? " hasn't" : "s haven't"} added a birthday to their profile, so they can't appear here.
        </div>
      )}
    </div>
  );
}
