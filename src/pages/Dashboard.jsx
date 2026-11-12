import { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LuArrowRight,
  LuCalendarDays,
  LuListChecks,
  LuClock,
  LuKanban,
  LuUserPlus
} from 'react-icons/lu';
import { useData } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { isMine as isPartyMine } from '../utils/permissions';
import GettingStarted from '../components/GettingStarted';
import KudosList from '../components/KudosList';
import NeedsYou from '../components/NeedsYou';
import { upcomingBirthdays } from '../utils/birthdays';
import { clickable } from '../utils/helpers';
import { upcomingAnniversaries, yearsLabel } from '../utils/anniversaries';
import { monthlyHighlights } from '../../functions/highlights.mjs';
import { receivedBy } from '../utils/kudos';

export default function Dashboard() {
  const { members = [], projects = [], events = [], currentUser, meetings: meetingsList = [], subscribeMyTasks, joinProject, kudos = [], subscribeMyActions, setActionDone } = useData();
  const { notify } = useNotify();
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

  // Projects that are archived or completed — their tasks are no longer active
  // work, so they must not surface in "My Tasks". A task can linger in a non-done
  // column even after its parent project is archived/done, which is why filtering
  // on the task status alone isn't enough.
  const closedProjectIds = useMemo(() => {
    const set = new Set();
    (Array.isArray(projects) ? projects : []).forEach((p) => {
      if (p && ['archived', 'done'].includes((p.status || '').toLowerCase())) set.add(p.id);
    });
    return set;
  }, [projects]);

  const myOpenTasks = useMemo(
    () => (Array.isArray(myTasks) ? myTasks : [])
      .filter((t) => t && (t.status || '').toLowerCase() !== 'done')
      .filter((t) => !closedProjectIds.has(t.projectId))
      .slice(0, 6),
    [myTasks, closedProjectIds]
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

  return (
    <div>
      <div className="welcome-hero">
        <h1>
          {getGreeting()}{currentUser?.name ? `, ${String(currentUser.name).trim().split(/\s+/)[0]}` : ''}!
        </h1>
        <p>
          {new Date().toLocaleDateString('en-GB', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}{' '}
          — Here's your overview for today.
        </p>
      </div>

      <NeedsYou tasks={myTasks} actions={myActions} />

      <GettingStarted />

      {/* ---------- My Work: this member's own tasks, meetings & projects ---------- */}
      <div style={{ marginBottom: 'var(--space-lg)' }}>
        <h3 style={{ fontSize: '0.98rem', fontWeight: 650, display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-primary)', margin: '0 0 12px' }}>
          <LuListChecks style={{ color: 'var(--accent-start)' }} /> My Work
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 'var(--space-md)' }}>

          {/* My Tasks */}
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', fontWeight: 650, color: 'var(--text-primary)', marginBottom: '12px' }}>
              <LuListChecks style={{ color: 'var(--accent-start)' }} /> My Tasks
              <span style={{ marginLeft: 'auto', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', background: 'var(--bg-tertiary)', borderRadius: '999px', padding: '2px 8px' }}>{myOpenTasks.length + myOpenActions.length}</span>
            </div>
            {/* Action items from meetings — tick them off right here. */}
            {myOpenActions.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: myOpenTasks.length ? '8px' : 0 }}>
                {myOpenActions.map((a) => (
                  <div key={a.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                    <input type="checkbox" aria-label="Mark done" onChange={() => setActionDone(a, true)} style={{ marginTop: '2px' }} />
                    <div style={{ minWidth: 0, cursor: 'pointer' }} onClick={() => navigate('/app/meetings')}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.text}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                        📝 From “{a.meetingTitle || 'a meeting'}”{a.dueDate ? ` · due ${a.dueDate}` : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {myOpenTasks.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {myOpenTasks.map((t) => {
                  const proj = projects.find((p) => p.id === t.projectId);
                  return (
                    <div
                      key={`${t.projectId}-${t.id}`}
                      onClick={() => t.projectId && navigate(`/app/projects/${t.projectId}`)}
                      className="hover-card-bg"
                      style={{ cursor: 'pointer', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}
                    >
                      <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title || 'Untitled task'}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                        {proj?.title || 'Project'} · {(t.status || 'todo').replace('-', ' ')}{t.dueDate ? ` · due ${t.dueDate}` : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              myOpenActions.length === 0 && <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', padding: '8px 0' }}>No open tasks assigned to you.</div>
            )}
          </div>

          {/* My Meetings */}
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', fontWeight: 650, color: 'var(--text-primary)', marginBottom: '12px' }}>
              <LuClock style={{ color: 'var(--accent-start)' }} /> My Upcoming Meetings
              <span style={{ marginLeft: 'auto', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', background: 'var(--bg-tertiary)', borderRadius: '999px', padding: '2px 8px' }}>{myMeetings.length}</span>
            </div>
            {myMeetings.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {myMeetings.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => navigate('/app/meetings')}
                    className="hover-card-bg"
                    style={{ cursor: 'pointer', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}
                  >
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.title}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>{formatDate(m.date)}{m.startTime ? ` · ${m.startTime}` : ''}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', padding: '8px 0' }}>No upcoming meetings you're part of.</div>
            )}
          </div>

          {/* My Projects */}
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', fontWeight: 650, color: 'var(--text-primary)', marginBottom: '12px' }}>
              <LuKanban style={{ color: 'var(--accent-start)' }} /> My Active Projects
              <span style={{ marginLeft: 'auto', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', background: 'var(--bg-tertiary)', borderRadius: '999px', padding: '2px 8px' }}>{myProjects.length}</span>
            </div>
            {myProjects.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {myProjects.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => navigate(`/app/projects/${p.id}`)}
                    className="hover-card-bg"
                    style={{ cursor: 'pointer', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}
                  >
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>{(p.status || 'todo').replace('-', ' ')}{typeof p.progress === 'number' ? ` · ${p.progress}%` : ''}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', padding: '8px 0' }}>No active projects assigned to you.</div>
            )}
          </div>
        </div>
      </div>


      {/* ---------- Coming up: the answer to "what's on?" ---------- */}
      <div style={{ marginBottom: 'var(--space-lg)', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.92rem', fontWeight: 650, color: 'var(--text-primary)' }}>
            <LuCalendarDays style={{ color: 'var(--accent-start)' }} /> Upcoming events
          </div>
          <button onClick={() => navigate('/app/events')} style={{ background: 'none', border: 'none', color: 'var(--accent-start)', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', padding: 0, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            All events <LuArrowRight />
          </button>
        </div>
        {upcomingEventsSlice.length === 0 ? (
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Nothing scheduled yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {upcomingEventsSlice.map((e) => (
              <div key={e.id} {...clickable(() => navigate(`/app/events?open=${encodeURIComponent(e.id)}`))} className="hover-card-bg"
                style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-subtle)', cursor: 'pointer' }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.title}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {formatDate(e.date)}{e.time ? ` · ${e.time}` : ''}{e.location ? ` · ${e.location}` : ''}{e.linkedProjectTitle ? ` · ${e.linkedProjectTitle}` : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ---------- Join a project ---------- */}
      {openProjects.length > 0 && (
        <div style={{ marginBottom: 'var(--space-lg)', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.92rem', fontWeight: 650, color: 'var(--text-primary)', marginBottom: '4px' }}>
            <LuUserPlus style={{ color: 'var(--accent-start)' }} /> Join a project
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '12px' }}>These are running now and could use a hand.</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {openProjects.map((p) => {
              const count = p.assignedMembers?.length || 0;
              return (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                      {count === 0 ? 'No one yet — be the first' : `${count} member${count > 1 ? 's' : ''}`}{p.dueDate ? ` · due ${p.dueDate}` : ''}
                    </div>
                  </div>
                  <button className="btn-primary" disabled={joiningId === p.id} onClick={() => handleJoin(p)} style={{ padding: '6px 14px', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                    {joiningId === p.id ? 'Joining…' : 'Join'}
                  </button>
                </div>
              );
            })}
          </div>
          <button onClick={() => navigate('/app/projects?scope=all')} style={{ marginTop: '10px', background: 'none', border: 'none', color: 'var(--accent-start)', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', padding: 0 }}>
            See all projects →
          </button>
        </div>
      )}

      {/* ---------- Last month's highlights (same as the Telegram post on the 1st) ---------- */}
      {(() => {
        const h = monthlyHighlights({ members, projects, events, kudos });
        if (h.empty) return null;
        const who = (list, max) => list.slice(0, max).map((m) => m.name).join(', ') + (list.length > max ? ` +${list.length - max}` : '');
        const tiles = [
          ['👋', 'New members', h.newMembers.length, who(h.newMembers, 3)],
          ['✅', 'Projects finished', h.projectsFinished.length, who(h.projectsFinished.map((p) => ({ name: p.title })), 2)],
          ['📅', 'Events held', h.eventsHeld.length, who(h.eventsHeld.map((e) => ({ name: e.title })), 2)],
          ['🙏', 'Most thanked', h.mostThanked.count ? who(h.mostThanked.members, 2) : '—', h.mostThanked.count ? `${h.mostThanked.count} thanks` : ''],
          ['🏆', 'Busiest department', h.busiestDepartment?.name || '—', ''],
        ];
        return (
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '18px', marginBottom: '24px' }}>
            <div style={{ fontSize: '0.92rem', fontWeight: 650, color: 'var(--text-primary)', marginBottom: '12px' }}>✨ {h.month.label} highlights</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
              {tiles.map(([icon, label, value, hint]) => (
                <div key={label} style={{ background: 'var(--bg-tertiary)', borderRadius: '10px', padding: '10px 12px', minWidth: 0 }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{icon} {label}</div>
                  <div style={{ fontSize: typeof value === 'number' ? '1.3rem' : '0.95rem', fontWeight: 750, color: 'var(--text-primary)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</div>
                  {hint && <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={hint}>{hint}</div>}
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* ---------- Birthdays + thanks ---------- */}
      {(() => {
        const birthdays = upcomingBirthdays(members, Date.now(), 7).slice(0, 6);
        const anniversaries = upcomingAnniversaries(members, Date.now(), 7).slice(0, 6);
        const myThanks = receivedBy(kudos, currentUser?.id).slice(0, 3);
        if (birthdays.length === 0 && anniversaries.length === 0 && myThanks.length === 0) return null;
        return (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 'var(--space-lg)', marginBottom: 'var(--space-lg)' }}>
            {birthdays.length > 0 && (
              <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '18px' }}>
                <div style={{ fontSize: '0.92rem', fontWeight: 650, color: 'var(--text-primary)', marginBottom: '10px' }}>🎂 Birthdays this week</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {birthdays.map(({ member, label, daysAway }) => (
                    <div key={member.id} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span onClick={() => navigate(`/app/team/${member.id}`)} style={{ flex: 1, minWidth: 0, cursor: 'pointer', fontSize: '0.85rem', color: 'var(--text-primary)', fontWeight: daysAway === 0 ? 700 : 500 }}>
                        {member.id === currentUser?.id && daysAway === 0 ? 'You — happy birthday! 🥳' : member.name}{member.department ? <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}> · {member.department}</span> : null}
                      </span>
                      <span style={{ fontSize: '0.75rem', fontWeight: 650, color: daysAway === 0 ? 'var(--accent-start)' : 'var(--text-secondary)' }}>{daysAway === 0 ? '🎉 Today' : label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {anniversaries.length > 0 && (
              <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '18px' }}>
                <div style={{ fontSize: '0.92rem', fontWeight: 650, color: 'var(--text-primary)', marginBottom: '10px' }}>🎉 SU anniversaries this week</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {anniversaries.map(({ member, years, label, daysAway }) => (
                    <div key={member.id} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span onClick={() => navigate(`/app/team/${member.id}`)} style={{ flex: 1, minWidth: 0, cursor: 'pointer', fontSize: '0.85rem', color: 'var(--text-primary)', fontWeight: daysAway === 0 ? 700 : 500 }}>
                        {member.id === currentUser?.id ? 'You' : member.name}
                        <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}> · {yearsLabel(years)} in the SU</span>
                      </span>
                      <span style={{ fontSize: '0.75rem', fontWeight: 650, color: daysAway === 0 ? 'var(--accent-start)' : 'var(--text-secondary)' }}>{daysAway === 0 ? '🎉 Today' : label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {myThanks.length > 0 && (
              <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '18px' }}>
                <div style={{ fontSize: '0.92rem', fontWeight: 650, color: 'var(--text-primary)', marginBottom: '10px' }}>🙏 Thanks you received</div>
                <KudosList items={myThanks} members={members} max={3} viewerId={currentUser?.id} />
                <button onClick={() => navigate('/app/profile')} style={{ marginTop: '10px', background: 'none', border: 'none', color: 'var(--accent-start)', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', padding: 0 }}>
                  See all on your profile →
                </button>
              </div>
            )}
          </div>
        );
      })()}

    </div>
  );
}
