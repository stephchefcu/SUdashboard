import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getInitials } from '../utils/helpers';
import { birthdaysInMonth, missingBirthdays, birthdayOn } from '../utils/birthdays';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const thisMonth = () => new Date(Date.now() + 5 * 3600e3).getUTCMonth() + 1; // Tashkent

/**
 * Team → Birthdays: everyone born in the chosen month (this month by
 * default), by day. Day and month only — never the year or an age.
 * `members` is the Team page's filtered list (department / search apply).
 */
export default function BirthdaysByMonth({ members = [] }) {
  const [month, setMonth] = useState(thisMonth);
  const list = useMemo(() => birthdaysInMonth(members, month), [members, month]);
  const missing = useMemo(() => missingBirthdays(members), [members]);
  const short = MONTHS[month - 1].slice(0, 3);

  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '18px', margin: '16px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>
          🎂 Birthdays in {MONTHS[month - 1]} <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>({list.length})</span>
        </div>
        <select className="form-select" value={month} onChange={(e) => setMonth(Number(e.target.value))} aria-label="Month" style={{ margin: 0, minWidth: '160px' }}>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
      </div>

      {list.length === 0 ? (
        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', padding: '6px 0' }}>No birthdays in {MONTHS[month - 1]}.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {list.map(({ member, day }) => {
            const today = birthdayOn(member, Date.now()) && month === thisMonth();
            return (
              <Link key={member.id} to={`/app/team/${member.id}`} className="hover-card-bg"
                style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 6px', borderTop: '1px solid var(--border-subtle)', textDecoration: 'none', borderRadius: '6px' }}>
                <span style={{ width: '54px', fontSize: '0.86rem', fontWeight: 700, color: today ? 'var(--accent-start)' : 'var(--text-primary)', flexShrink: 0 }}>{day} {short}</span>
                <span style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', fontSize: '0.72rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                  {member.avatar ? <img src={member.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : getInitials(member.name || '?')}
                </span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)' }}>{member.name}{today ? ' 🎉 today' : ''}</span>
                  <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)' }}>{member.department || 'No department'}</span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
      {missing > 0 && (
        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '10px' }}>
          {missing} member{missing === 1 ? " hasn't" : "s haven't"} added a birthday to their profile, so they can't appear here.
        </div>
      )}
    </div>
  );
}
