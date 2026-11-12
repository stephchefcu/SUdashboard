import { useState, useEffect, useMemo } from 'react';
import { useData } from '../../context/DataContext';
import KudosList from '../KudosList';
import { receivedBy } from '../../utils/kudos';
import { memberStats } from '../../utils/memberStats';
import { yearsLabel } from '../../utils/anniversaries';

const panel = { marginTop: '24px', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '16px', padding: '24px' };
const heading = { margin: '0 0 14px', fontSize: '1.05rem', fontWeight: 750, color: 'var(--text-primary)' };

/** "By the numbers" and "Thanks received" under a member's profile. */
export default function ProfileStats({ member, isMyProfile }) {
  const { members = [], kudos = [], events = [], projects = [], meetings = [], subscribeMyTasks, currentUser } = useData();

  // Their tasks (collection group, assignedTo == uid) for "Tasks done".
  const [memberTasks, setMemberTasks] = useState([]);
  useEffect(() => {
    if (!member.id || !subscribeMyTasks) return undefined;
    return subscribeMyTasks(member.id, setMemberTasks);
  }, [member.id, subscribeMyTasks]);

  const stats = useMemo(
    () => memberStats(member, { events, projects, meetings, kudos, tasks: memberTasks }),
    [member, events, projects, meetings, kudos, memberTasks],
  );
  const received = receivedBy(kudos, member.id);

  return (
    <>
      <div style={panel}>
        <h3 style={heading}>📊 By the numbers</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '12px' }}>
          {[
            ['Events attended', stats.eventsAttended],
            ['Projects', stats.projects, stats.projectsFinished ? `${stats.projectsFinished} finished` : ''],
            ['Tasks done', stats.tasksDone],
            ['Meetings', stats.meetings],
            ['Thanks received', stats.thanks],
            ['In the SU', stats.yearsInSu == null ? '—' : stats.yearsInSu < 1 ? '< 1 year' : yearsLabel(stats.yearsInSu)],
          ].map(([label, value, hint]) => (
            <div key={label} style={{ background: 'var(--bg-tertiary)', borderRadius: '12px', padding: '12px 14px' }}>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.2 }}>{value}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>{label}{hint ? ` · ${hint}` : ''}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={panel}>
        <h3 style={heading}>
          🙏 Thanks received {received.length > 0 && <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>({received.length})</span>}
        </h3>
        <KudosList items={received} members={members} max={30} viewerId={currentUser?.id}
          empty={isMyProfile ? 'No thanks yet — they appear here when teammates thank you for your work.' : 'No thanks yet. Be the first — use “Say thanks” above.'} />
      </div>
    </>
  );
}
