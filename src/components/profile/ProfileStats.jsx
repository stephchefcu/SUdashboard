import { useState, useEffect, useMemo } from 'react';
import { useSession, usePeople, useWork, useActions, useHistory } from '../../context/DataContext';
import { LuChartNoAxesColumn, LuHeartHandshake } from 'react-icons/lu';
import KudosList from '../KudosList';
import { Card, SectionTitle, StatTile } from '../ui';
import { receivedBy } from '../../utils/kudos';
import { memberStats } from '../../utils/memberStats';
import { yearsLabel } from '../../utils/anniversaries';


/** "By the numbers" and "Thanks received" under a member's profile. */
export default function ProfileStats({ member, isMyProfile }) {
  const { currentUser } = useSession();
  const { members = [] } = usePeople();
  const { kudos = [], events = [], projects = [], meetings = [] } = useWork();
  const { subscribeMyTasks } = useActions();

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
  // Counts go back to the member's first day, so they need the full history.
  const historyReady = useHistory();
  const n = (v) => (historyReady ? v : '…');

  return (
    <div className="ui-stack" style={{ marginTop: '24px' }}>
      <Card size="lg">
        <SectionTitle icon={LuChartNoAxesColumn}>By the numbers</SectionTitle>
        <div className="ui-stat-grid">
          <StatTile label="Events attended" value={n(stats.eventsAttended)} />
          <StatTile label="Projects" value={n(stats.projects)} hint={historyReady && stats.projectsFinished ? `${stats.projectsFinished} finished` : ''} />
          <StatTile label="Tasks done" value={stats.tasksDone} />
          {/* Meetings are private to their people: a member only sees the ones
              they share with someone else, so another's count would be wrong. */}
          {(isMyProfile || currentUser?.isAdmin) && <StatTile label="Meetings" value={n(stats.meetings)} />}
          <StatTile label="Thanks received" value={stats.thanks} />
          <StatTile label="In the SU" value={stats.yearsInSu == null ? '—' : stats.yearsInSu < 1 ? '< 1 year' : yearsLabel(stats.yearsInSu)} />
        </div>
      </Card>

      <Card size="lg">
        <SectionTitle icon={LuHeartHandshake} count={received.length > 0 ? received.length : undefined}>Thanks received</SectionTitle>
        <KudosList items={received} members={members} max={30} viewerId={currentUser?.id}
          empty={isMyProfile ? 'No thanks yet — they appear here when teammates thank you for your work.' : 'No thanks yet. Be the first — use “Say thanks” above.'} />
      </Card>
    </div>
  );
}
