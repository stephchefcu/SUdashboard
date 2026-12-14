import { givenName } from '../utils/names';
import { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LuSparkles, LuListChecks, LuClock, LuKanban, LuUserPlus, LuCake, LuPartyPopper, LuHeartHandshake,
  LuCalendarDays, LuCalendarCheck, LuCircleCheck, LuTrophy,
} from 'react-icons/lu';
import { useSession, usePeople, useWork, useActions } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { isMine as isPartyMine } from '../utils/permissions';
import GettingStarted from '../components/GettingStarted';
import KudosList from '../components/KudosList';
import NeedsYou from '../components/NeedsYou';
import NoticeBoard from '../components/NoticeBoard';
import { SentRequests } from '../components/Requests';
import { Card, SectionTitle, StatTile, Avatar, Badge, Collapsible } from '../components/ui';
import { upcomingBirthdays } from '../utils/birthdays';
import { upcomingAnniversaries, yearsLabel } from '../utils/anniversaries';
import { monthlyHighlights } from '../../functions/highlights.mjs';
import { receivedBy } from '../utils/kudos';

export default function Dashboard() {
  const { currentUser } = useSession();
  const { members = [] } = usePeople();
  const { projects = [], events = [], meetings: meetingsList = [], kudos = [] } = useWork();
  const { subscribeMyTasks, joinProject, subscribeMyActions, setActionDone } = useActions();
  const { notify, undoable } = useNotify();
  const navigate = useNavigate();

  // ----- "Join a project": running projects this member isn't on yet -----
  // Fewest people first — those are the ones that most need a hand. This is the
  // in-app half of the weekly digest's "Projects looking for people".
  const openProjects = useMemo(() => (Array.isArray(projects) ? projects : [])
    .filter((p) => p && ['todo', 'in-progress'].includes((p.status || '').toLowerCase()) && !isPartyMine(p, currentUser))
    .sort((a, b) => (a.assignedMembers?.length || 0) - (b.assignedMembers?.length || 0))
    .slice(0, 3), [projects, currentUser]);
  const [joiningId, setJoiningId] = useState(null);
  const handleJoin = async (p) => {
    setJoiningId(p.id);
    const ok = await joinProject(p);
    setJoiningId(null);
    if (ok) notify(`You joined “${p.title || 'the project'}” 🎉`, 'success');
  };

  // ----- "My Work": the signed-in member's own tasks, meetings and projects -----
  // Identifiers a record might reference this member by (id/uid/name/username).
  const myIds = useMemo(
    () => [currentUser?.id, currentUser?.uid, currentUser?.name, currentUser?.username].filter(Boolean),
    [currentUser]
  );

  // Tasks are stored per-project, so aggregate mine via a collection-group query.
  const [myTasks, setMyTasks] = useState([]);
  useEffect(() => {
    const uid = currentUser?.id || currentUser?.uid;
    if (!uid || !subscribeMyTasks) { setMyTasks([]); return; }
    const unsub = subscribeMyTasks(uid, setMyTasks);
    return () => unsub && unsub();
  }, [currentUser, subscribeMyTasks]);

  // Meeting action items assigned to me (open ones), shown with my tasks.
  const [myActions, setMyActions] = useState([]);
  useEffect(() => {
    const uid = currentUser?.id;
    if (!uid || !subscribeMyActions) return undefined;
    return subscribeMyActions(uid, setMyActions);
  }, [currentUser?.id, subscribeMyActions]);
  const myOpenActions = useMemo(() => myActions.filter((a) => !a.done && !a.taskId)
    .sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999'))).slice(0, 6), [myActions]);

  // Tasks count as active work only while their project is open. A task can
  // linger in a non-done column after its project is archived/done, and a
  // project that isn't loaded at all is long finished (every open project is —
  // see utils/liveWindow.js), so filtering on the task status alone isn't enough.
  const openProjectIds = useMemo(() => new Set((Array.isArray(projects) ? projects : [])
    .filter((p) => p && !['archived', 'done'].includes((p.status || '').toLowerCase()))
    .map((p) => p.id)), [projects]);

  const myOpenTasks = useMemo(
    () => (Array.isArray(myTasks) ? myTasks : [])
      .filter((t) => t && (t.status || '').toLowerCase() !== 'done')
      .filter((t) => openProjectIds.has(t.projectId))
      .slice(0, 6),
    [myTasks, openProjectIds]
  );

  const myMeetings = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return (Array.isArray(meetingsList) ? meetingsList : [])
      .filter((m) => m && m.date && !isNaN(new Date(m.date)) && new Date(m.date) >= today &&
        (myIds.includes(m.organizer) || (Array.isArray(m.attendees) && m.attendees.some((a) => myIds.includes(a)))))
      .sort((a, b) => `${a.date}${a.startTime || ''}`.localeCompare(`${b.date}${b.startTime || ''}`))
      .slice(0, 5);
  }, [meetingsList, myIds]);

  const myProjects = useMemo(
    () => (Array.isArray(projects) ? projects : [])
      .filter((p) => p && !['archived', 'done'].includes((p.status || '').toLowerCase()) &&
        (myIds.includes(p.createdBy) || (Array.isArray(p.assignedMembers) && p.assignedMembers.some((a) => myIds.includes(a)))))
      .slice(0, 5),
    [projects, myIds]
  );

  const upcomingEventsSlice = useMemo(() => {
    // Live events from today on (proposals and finished ones aren't "coming up").
    const today = new Date().toLocaleDateString('en-CA');
    const notOn = ['proposed', 'denied', 'cancelled', 'archived', 'completed'];
    return (Array.isArray(events) ? events : [])
      .filter((e) => e && typeof e.date === 'string' && e.date >= today && !notOn.includes((e.status || '').toLowerCase()))
      .sort((a, b) => a.date.localeCompare(b.date) || String(a.time || '').localeCompare(String(b.time || '')))
      .slice(0, 5);
  }, [events]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
    });
  };

  const birthdays = upcomingBirthdays(members, Date.now(), 7).slice(0, 6);
  const anniversaries = upcomingAnniversaries(members, Date.now(), 7).slice(0, 6);
  const myThanks = receivedBy(kudos, currentUser?.id).slice(0, 3);
  const highlights = monthlyHighlights({ members, projects, events, kudos });
  const who = (list, max) => list.slice(0, max).map((m) => m.name).join(', ') + (list.length > max ? ` +${list.length - max}` : '');
  const firstName = givenName(currentUser?.name);

  return (
    <div className="ui-stack">
      <div className="welcome-hero">
        <h1>{getGreeting()}{firstName ? `, ${firstName}` : ''}!</h1>
        <p>{new Date().toLocaleDateString('en-GB', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
      </div>

      {/* 0 — admin notices to everyone, while they last. */}
      <NoticeBoard />

      {/* 1 — what needs me now. The only "primary" card on the page. */}
      <NeedsYou tasks={myTasks} actions={myActions} />
      <SentRequests />
      <GettingStarted />

      {/* 2 — my own work */}
      <section>
        <SectionTitle icon={LuListChecks} as="h2">My work</SectionTitle>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 'var(--space-md)' }}>
          <Card variant="quiet">
            <SectionTitle icon={LuListChecks} count={myOpenTasks.length + myOpenActions.length}>Tasks</SectionTitle>
            {/* Action items from meetings — tick them off right here. */}
            {myOpenActions.map((a) => (
              <div key={a.id} className="ui-row">
                <input type="checkbox" aria-label={`Mark “${a.text}” done`} onChange={async () => { await setActionDone(a, true); undoable.done('Action item done ✅', () => setActionDone(a, false)); }} style={{ width: '18px', height: '18px', accentColor: 'var(--accent-start)', flexShrink: 0 }} />
                <button type="button" className="ui-row-main" onClick={() => navigate(a.meetingId ? `/app/meetings?open=${a.meetingId}` : '/app/meetings')}>
                  <span className="ui-row-title">{a.text}</span>
                  <span className="ui-row-sub">From “{a.meetingTitle || 'a meeting'}”{a.dueDate ? ` · due ${formatDate(a.dueDate)}` : ''}</span>
                </button>
              </div>
            ))}
            {myOpenTasks.map((t) => {
              const proj = projects.find((p) => p.id === t.projectId);
              return (
                <div key={`${t.projectId}-${t.id}`} className="ui-row">
                  <button type="button" className="ui-row-main" onClick={() => t.projectId && navigate(`/app/projects/${t.projectId}`)}>
                    <span className="ui-row-title">{t.title || 'Untitled task'}</span>
                    <span className="ui-row-sub">{proj?.title || 'Project'}{t.dueDate ? ` · due ${formatDate(t.dueDate)}` : ''}</span>
                  </button>
                  <Badge status={t.status || 'todo'} />
                </div>
              );
            })}
            {myOpenTasks.length + myOpenActions.length === 0 && <div className="ui-empty">No open tasks assigned to you.</div>}
          </Card>

          <Card variant="quiet">
            <SectionTitle icon={LuClock} count={myMeetings.length}>Upcoming meetings</SectionTitle>
            {myMeetings.map((m) => (
              <div key={m.id} className="ui-row">
                <button type="button" className="ui-row-main" onClick={() => navigate(`/app/meetings?open=${m.id}`)}>
                  <span className="ui-row-title">{m.title}</span>
                  <span className="ui-row-sub">{formatDate(m.date)}{m.startTime ? ` · ${m.startTime}` : ''}{m.location ? ` · ${m.location}` : ''}</span>
                </button>
                {(m.status || '').toLowerCase() === 'proposed' && <Badge status="proposed" />}
              </div>
            ))}
            {myMeetings.length === 0 && <div className="ui-empty">No upcoming meetings you’re part of.</div>}
          </Card>

          <Card variant="quiet">
            <SectionTitle icon={LuKanban} count={myProjects.length}>Active projects</SectionTitle>
            {myProjects.map((p) => (
              <div key={p.id} className="ui-row">
                <button type="button" className="ui-row-main" onClick={() => navigate(`/app/projects/${p.id}`)}>
                  <span className="ui-row-title">{p.title}</span>
                  <span className="ui-row-sub">{typeof p.progress === 'number' ? `${p.progress}% done` : 'No progress yet'}{p.dueDate ? ` · due ${formatDate(p.dueDate)}` : ''}</span>
                </button>
                <Badge status={p.status || 'todo'} />
              </div>
            ))}
            {myProjects.length === 0 && <div className="ui-empty">No active projects assigned to you.</div>}
          </Card>
        </div>
      </section>

      {/* 3 — what's on, and where help is needed */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 'var(--space-md)', alignItems: 'start' }}>
        <Card variant="quiet">
          <SectionTitle icon={LuCalendarDays} action={<button type="button" className="ui-link" onClick={() => navigate('/app/events')}>All events</button>}>Upcoming events</SectionTitle>
          {upcomingEventsSlice.map((event) => (
            <div key={event.id} className="ui-row">
              <button type="button" className="ui-row-main" onClick={() => navigate(`/app/events?open=${event.id}`)}>
                <span className="ui-row-title">{event.title}</span>
                <span className="ui-row-sub">{[formatDate(event.date), event.time, event.location, event.linkedProjectTitle].filter(Boolean).join(' · ')}</span>
              </button>
              {(event.status || '').toLowerCase() === 'proposed' && <Badge status="proposed" />}
            </div>
          ))}
          {upcomingEventsSlice.length === 0 && <div className="ui-empty">Nothing scheduled yet.</div>}
        </Card>

        {openProjects.length > 0 && (
          <Card variant="quiet">
            <SectionTitle icon={LuUserPlus} action={<button type="button" className="ui-link" onClick={() => navigate('/app/projects?scope=all')}>See all</button>}>Join a project</SectionTitle>
            {openProjects.map((p) => {
              const count = p.assignedMembers?.length || 0;
              return (
                <div key={p.id} className="ui-row">
                  <button type="button" className="ui-row-main" onClick={() => navigate(`/app/projects/${p.id}`)}>
                    <span className="ui-row-title">{p.title}</span>
                    <span className="ui-row-sub">{count === 0 ? 'No one yet — be the first' : `${count} member${count > 1 ? 's' : ''}`}{p.dueDate ? ` · due ${formatDate(p.dueDate)}` : ''}</span>
                  </button>
                  <button type="button" className="btn-secondary" disabled={joiningId === p.id} onClick={() => handleJoin(p)} style={{ padding: '6px 14px', fontSize: '0.78rem', whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {joiningId === p.id ? 'Joining…' : 'Join'}
                  </button>
                </div>
              );
            })}
          </Card>
        )}
      </div>

      {/* 4 — the team: who to celebrate */}
      {(birthdays.length > 0 || anniversaries.length > 0 || myThanks.length > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 'var(--space-md)' }}>
          {birthdays.length > 0 && (
            <Card variant="quiet">
              <SectionTitle icon={LuCake}>Birthdays this week</SectionTitle>
              {birthdays.map(({ member, label, daysAway }) => (
                <div key={member.id} className="ui-row">
                  <Avatar member={member} />
                  <button type="button" className="ui-row-main" onClick={() => navigate(`/app/team/${member.id}`)}>
                    <span className="ui-row-title">{member.id === currentUser?.id && daysAway === 0 ? 'Happy birthday! 🥳' : member.name}</span>
                    <span className="ui-row-sub">{member.department || 'No department'}</span>
                  </button>
                  {daysAway === 0 ? <Badge tone="accent">🎉 Today</Badge> : <Badge>{label}</Badge>}
                </div>
              ))}
            </Card>
          )}
          {anniversaries.length > 0 && (
            <Card variant="quiet">
              <SectionTitle icon={LuPartyPopper}>SU anniversaries this week</SectionTitle>
              {anniversaries.map(({ member, years, label, daysAway }) => (
                <div key={member.id} className="ui-row">
                  <Avatar member={member} />
                  <button type="button" className="ui-row-main" onClick={() => navigate(`/app/team/${member.id}`)}>
                    <span className="ui-row-title">{member.id === currentUser?.id ? 'You' : member.name}</span>
                    <span className="ui-row-sub">{yearsLabel(years)} in the SU</span>
                  </button>
                  {daysAway === 0 ? <Badge tone="accent">🎉 Today</Badge> : <Badge>{label}</Badge>}
                </div>
              ))}
            </Card>
          )}
          {myThanks.length > 0 && (
            <Card variant="quiet">
              <SectionTitle icon={LuHeartHandshake} action={<button type="button" className="ui-link" onClick={() => navigate('/app/profile')}>See all</button>}>Thanks you received</SectionTitle>
              <KudosList items={myThanks} members={members} max={3} viewerId={currentUser?.id} />
            </Card>
          )}
        </div>
      )}

      {/* 5 — background reading: folds away, and remembers that it did */}
      {!highlights.empty && (
        <Collapsible id="dash-highlights" icon={LuSparkles} title={`${highlights.month.label} highlights`}>
          <div className="ui-stat-grid">
            <StatTile icon={LuUserPlus} label="New members" value={highlights.newMembers.length} hint={who(highlights.newMembers, 3)} />
            <StatTile icon={LuCircleCheck} label="Projects finished" value={highlights.projectsFinished.length} hint={highlights.targetsHit.length
              ? `${highlights.targetsHit.length} hit ${highlights.targetsHit.length === 1 ? 'its' : 'their'} target`
              : who(highlights.projectsFinished.map((p) => ({ name: p.title })), 2)} />
            <StatTile icon={LuCalendarCheck} label="Events held" value={highlights.eventsHeld.length} hint={who(highlights.eventsHeld.map((e) => ({ name: e.title })), 2)} />
            <StatTile icon={LuHeartHandshake} label="Most thanked" value={highlights.mostThanked.count ? who(highlights.mostThanked.members, 2) : '—'} hint={highlights.mostThanked.count ? `${highlights.mostThanked.count} thanks` : ''} />
            <StatTile icon={LuTrophy} label="Busiest department" value={highlights.busiestDepartment?.name || '—'} />
          </div>
        </Collapsible>
      )}

    </div>
  );
}
