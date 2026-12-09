import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LuTrash2, LuSave, LuArrowRight } from 'react-icons/lu';
import { useSession, usePeople, useWork, useActions } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { isParty } from '../utils/permissions';
import { formatDate } from '../utils/helpers';

const sectionLabel = { fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '6px' };

/**
 * A meeting's minutes: free-text notes, and action items — "who does what by
 * when". Each item can be ticked done (by its assignee too), and turned into a
 * task on a project board. The assignee gets a Telegram reminder the day
 * before it's due (functions/taskReminders.js).
 * Who may edit (mirrors firestore.rules): admins, the meeting's people, and
 * its attendees; attendees may change the notes but not the meeting itself.
 */
export default function MeetingMinutes({ meeting }) {
  const { currentUser } = useSession();
  const { members = [] } = usePeople();
  const { projects = [] } = useWork();
  const { saveMeeting, subscribeMeetingActions, saveAction, setActionDone, deleteAction, sendActionToProject } = useActions();
  const { notify, confirm } = useNotify();

  const canManage = !!currentUser && (currentUser.isAdmin || isParty(meeting, currentUser)
    || (Array.isArray(meeting.attendees) && meeting.attendees.includes(currentUser.id)));

  // ----- Notes -----
  const [notes, setNotes] = useState(meeting.notes || '');
  const [savingNotes, setSavingNotes] = useState(false);
  useEffect(() => { setNotes(meeting.notes || ''); }, [meeting.id, meeting.notes]);
  const notesChanged = notes !== (meeting.notes || '');
  const saveNotes = async () => {
    setSavingNotes(true);
    try {
      await saveMeeting({ ...meeting, notes: notes.slice(0, 20000) }, { base: meeting });
      notify('Notes saved.', 'success');
    } finally {
      setSavingNotes(false);
    }
  };

  // ----- Action items -----
  const [actions, setActions] = useState([]);
  useEffect(() => subscribeMeetingActions(meeting.id, setActions), [meeting.id, subscribeMeetingActions]);
  const people = useMemo(() => {
    const ids = new Set([meeting.organizer, ...(meeting.attendees || [])].filter(Boolean));
    const inMeeting = members.filter((m) => m && ids.has(m.id) && (m.status || '') !== 'archived');
    const others = members.filter((m) => m && !ids.has(m.id) && (m.status || '') !== 'archived');
    return [...inMeeting, ...others];
  }, [members, meeting.organizer, meeting.attendees]);
  const nameOf = (id) => members.find((m) => m.id === id)?.name || '—';

  const [text, setText] = useState('');
  const [assignee, setAssignee] = useState('');
  const [due, setDue] = useState('');
  const [adding, setAdding] = useState(false);
  const add = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setAdding(true);
    try {
      await saveAction({ meetingId: meeting.id, meetingTitle: meeting.title, text, assignee, dueDate: due, done: false });
      setText(''); setAssignee(''); setDue('');
    } catch (err) {
      console.error(err);
      notify('Could not add the action item.', 'error');
    } finally {
      setAdding(false);
    }
  };

  const toggle = async (a) => {
    try { await setActionDone(a, !a.done); } catch { notify('Could not update it.', 'error'); }
  };
  const remove = async (a) => {
    if (!(await confirm({ title: 'Delete this action item?', message: `“${a.text}”`, confirmText: 'Delete' }))) return;
    try { await deleteAction(a); } catch { notify('Could not delete it.', 'error'); }
  };

  // "→ Project": running projects this person can add tasks to.
  const myProjects = useMemo(() => projects.filter((p) => p && ['todo', 'in-progress'].includes(String(p.status || '').toLowerCase())
    && (currentUser?.isAdmin || isParty(p, currentUser))), [projects, currentUser]);
  const [movingId, setMovingId] = useState(null);
  const toProject = async (a, projectId) => {
    const project = projects.find((p) => p.id === projectId);
    if (!project) return;
    try {
      await sendActionToProject(a, project);
      notify(`Added to “${project.title}” as a task.`, 'success');
    } catch (err) {
      console.error(err);
      notify('Could not add it to that project.', 'error');
    } finally {
      setMovingId(null);
    }
  };

  const open = actions.filter((a) => !a.done).sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')));
  const done = actions.filter((a) => a.done);

  return (
    <div style={{ marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <div style={sectionLabel}>Notes</div>
        {canManage ? (
          <>
            <textarea className="form-textarea" rows={5} value={notes} maxLength={20000} onChange={(e) => setNotes(e.target.value)}
              placeholder="What was discussed and decided…" style={{ width: '100%', resize: 'vertical', margin: 0 }} />
            {notesChanged && (
              <button type="button" className="btn-primary" onClick={saveNotes} disabled={savingNotes} style={{ marginTop: '6px', padding: '6px 14px' }}>
                <LuSave size={14} /> {savingNotes ? 'Saving…' : 'Save notes'}
              </button>
            )}
          </>
        ) : (
          <p style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: '0.88rem', color: meeting.notes ? 'var(--text-secondary)' : 'var(--text-muted)' }}>
            {meeting.notes || 'No notes yet.'}
          </p>
        )}
      </div>

      <div>
        <div style={sectionLabel}>Action items {open.length > 0 && `(${open.length} open)`}</div>
        {actions.length === 0 && <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '8px' }}>None yet — add who does what, and by when.</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {[...open, ...done].map((a) => {
            const mayTick = canManage || a.assignee === currentUser?.id;
            const linked = a.projectId && projects.find((p) => p.id === a.projectId);
            return (
              <div key={a.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', padding: '8px 10px', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', background: 'var(--bg-secondary)' }}>
                <input type="checkbox" checked={!!a.done} disabled={!mayTick} onChange={() => toggle(a)} aria-label={a.done ? 'Mark not done' : 'Mark done'} style={{ marginTop: '3px' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '0.86rem', color: a.done ? 'var(--text-muted)' : 'var(--text-primary)', textDecoration: a.done ? 'line-through' : 'none', overflowWrap: 'anywhere' }}>{a.text}</div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    {a.assignee ? nameOf(a.assignee) : 'Unassigned'}{a.dueDate ? ` · due ${formatDate(a.dueDate)}` : ''}
                    {linked && <> · <Link className="ui-inline-link" to={`/app/projects/${encodeURIComponent(linked.id)}${a.taskId ? `?task=${encodeURIComponent(a.taskId)}` : ''}`}>task in “{linked.title}”</Link></>}
                  </div>
                </div>
                {canManage && !a.done && !a.projectId && myProjects.length > 0 && (
                  movingId === a.id ? (
                    <select className="form-select" autoFocus defaultValue="" onChange={(e) => e.target.value && toProject(a, e.target.value)} onBlur={() => setMovingId(null)}
                      style={{ margin: 0, maxWidth: '160px', fontSize: '0.78rem', padding: '4px' }}>
                      <option value="" disabled>Add to project…</option>
                      {myProjects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                    </select>
                  ) : (
                    <button type="button" onClick={() => setMovingId(a.id)} title="Add it to a project's task board"
                      style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '0.74rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '3px', whiteSpace: 'nowrap' }}>
                      <LuArrowRight size={12} /> Project
                    </button>
                  )
                )}
                {canManage && (
                  <button type="button" onClick={() => remove(a)} aria-label="Delete action item" style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px' }}>
                    <LuTrash2 size={13} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {canManage && (
          <form onSubmit={add} style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
            <input className="form-input" placeholder="Action — e.g. Book the hall" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} style={{ flex: '2 1 200px', margin: 0 }} />
            <select className="form-select" value={assignee} onChange={(e) => setAssignee(e.target.value)} style={{ flex: '1 1 140px', margin: 0 }} aria-label="Who">
              <option value="">Who?</option>
              {people.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <input type="date" className="form-input" value={due} onChange={(e) => setDue(e.target.value)} style={{ flex: '1 1 130px', margin: 0 }} aria-label="Due date" />
            <button type="submit" className="btn-primary" disabled={adding || !text.trim()} style={{ padding: '6px 14px' }}>{adding ? 'Adding…' : '+ Add'}</button>
          </form>
        )}
        {canManage && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>With a due date, the person gets a Telegram reminder the day before.</div>}
      </div>
    </div>
  );
}
