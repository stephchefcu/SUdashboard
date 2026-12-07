import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuUsersRound } from 'react-icons/lu';
import { usePeople, useWork, useHistory } from '../context/DataContext';
import { useRememberedView } from '../hooks/useRememberedView';
import { engagement } from '../utils/engagement';
import { Avatar, Badge, Collapsible, StatTile, LoadingPast } from './ui';

const fmt = (d) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '—');
const pct = (r) => (r == null ? '—' : `${r}%`);
const tone = (r) => (r == null ? 'neutral' : r >= 75 ? 'success' : r >= 50 ? 'warning' : 'danger');

/**
 * Analytics → Attendance & engagement: meeting check-ins (Telegram "I'm here")
 * and event RSVPs per department and member, and who's drifting away.
 */
export default function EngagementPanel() {
  const { members = [] } = usePeople();
  const { meetings = [], events = [] } = useWork();
  const navigate = useNavigate();
  const [days, setDays] = useRememberedView('analytics:engagementDays', 90, [30, 90, 180]);
  const r = useMemo(() => engagement({ members, meetings, events, days }), [members, meetings, events, days]);
  const open = (m) => navigate(`/app/team/${m.id}`);
  // 90 / 180 days and "took part before" reach past the recent window.
  const historyReady = useHistory();

  if (!historyReady) {
    return (
      <div className="ui-card">
        <h3 className="ui-section-title" style={{ margin: 0 }}><LuUsersRound aria-hidden="true" /> Attendance &amp; engagement</h3>
        <LoadingPast>Loading attendance…</LoadingPast>
      </div>
    );
  }

  return (
    <div className="ui-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
        <h3 className="ui-section-title" style={{ margin: 0 }}><LuUsersRound aria-hidden="true" /> Attendance &amp; engagement</h3>
        <div className="view-toggle" role="group" aria-label="Period">
          {[30, 90, 180].map((d) => (
            <button key={d} type="button" className={`view-toggle-btn ${days === d ? 'active' : ''}`} onClick={() => setDays(d)}>{d} days</button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: '12px', marginBottom: '18px' }}>
        <StatTile label="Meetings with check-in" value={r.trackedMeetings} />
        <StatTile label="Meeting attendance" value={pct(r.attendanceRate)} tone={r.attendanceRate == null ? undefined : tone(r.attendanceRate)} />
        <StatTile label="Past events" value={r.events} />
        <StatTile label="“I’m going” RSVPs" value={r.rsvps} />
      </div>

      <div className="ui-card-subtitle" style={{ marginBottom: '6px' }}>By department</div>
      {r.departments.map((d) => (
        <div key={d.name} className="ui-row">
          <div className="ui-row-main">
            <span className="ui-row-title">{d.name}</span>
            <span className="ui-row-sub">{d.members} member{d.members === 1 ? '' : 's'} · {d.going} RSVP{d.going === 1 ? '' : 's'}</span>
          </div>
          <Badge tone={tone(d.rate)} title="Meeting attendance">{d.rate == null ? 'No check-ins yet' : `${d.rate}% at meetings`}</Badge>
        </div>
      ))}

      {r.drifting.length > 0 && (
        <>
          <div className="ui-card-subtitle" style={{ margin: '18px 0 6px' }}>Drifting away — took part before, nothing in the last 30 days</div>
          {r.drifting.slice(0, 8).map(({ member, last }) => (
            <div key={member.id} className="ui-row">
              <Avatar member={member} size={30} />
              <button type="button" className="ui-row-main" onClick={() => open(member)}>
                <span className="ui-row-title">{member.name}</span>
                <span className="ui-row-sub">{member.department || 'No department'} · last seen {fmt(last)}</span>
              </button>
            </div>
          ))}
        </>
      )}

      <div style={{ marginTop: '18px' }}>
        <Collapsible id="engagement-members" title="Every member" count={r.members.length} defaultOpen={false}>
          {r.members.map((s) => (
            <div key={s.member.id} className="ui-row">
              <Avatar member={s.member} size={30} />
              <button type="button" className="ui-row-main" onClick={() => open(s.member)}>
                <span className="ui-row-title">{s.member.name}</span>
                <span className="ui-row-sub">
                  {s.invited ? `${s.attended} of ${s.invited} meetings` : 'No tracked meetings'} · {s.going} event{s.going === 1 ? '' : 's'} · last seen {fmt(s.last)}
                </span>
              </button>
              {s.rate != null && <Badge tone={tone(s.rate)}>{s.rate}%</Badge>}
            </div>
          ))}
        </Collapsible>
      </div>
      <p className="ui-card-subtitle" style={{ marginTop: '12px', lineHeight: 1.5 }}>
        Meeting attendance comes from the Telegram “I’m here” check-in, so it starts with meetings held after it was switched on. Events count “I’m going” replies.
      </p>
    </div>
  );
}
