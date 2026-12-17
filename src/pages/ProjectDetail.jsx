import { givenName } from '../utils/names';
import { progressFromTasks } from '../utils/projectProgress';
import React, { useState, useEffect, useMemo } from 'react';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { toneOf, priorityTone, toneStyle, statusLabel } from '../utils/tones';
import { useSession, usePeople, useWork, useChatState, useActions, useHistory } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { clickable, formatDate } from '../utils/helpers';
import { canAccess } from '../utils/permissions';
import ChatPanel from '../components/ChatPanel';
import Modal from '../components/Modal';
import { Field, FieldRow, Badge, Avatar, Tabs, Breadcrumb, LoadingPast } from '../components/ui';
import ProjectResources from '../components/ProjectResources';
import ProjectEvents from '../components/ProjectEvents';
import ThankButton from '../components/ThankButton';
import SmartGoal from '../components/SmartGoal';
import { taskItemId } from '../utils/kudos';
import { templateFromProject } from '../utils/templates';
import { chatKey } from '../utils/chat';
import { splitDone, DONE_SHOWN, cleanChecklist, checklistProgress, toggleStep, stepId, MAX_STEPS, MAX_STEP_CHARS } from '../utils/taskBoard';
import {
  LuArrowLeft,
  LuPlus,
  LuPencil,
  LuTrash2,
  LuCalendar,
  LuUsers,
  LuCircleAlert,
  LuMessageCircle,
  LuClock,
  LuKanban,
  LuLink,
  LuCalendarDays,
  LuLock,
  LuCircleCheck,
  LuListChecks,
  LuChevronDown,
  LuX,
} from 'react-icons/lu';

const taskColumns = [
  { key: 'todo', label: 'To do', color: 'var(--neutral-solid)' },
  { key: 'in-progress', label: 'In progress', color: 'var(--info)' },
  { key: 'done', label: 'Done', color: 'var(--success)' },
];

const STATUS_LABEL = { 'todo': 'To do', 'in-progress': 'In progress', 'done': 'Done', 'archived': 'Archived', 'proposed': 'Proposed', 'denied': 'Denied' };
const statusStyleOf = (status) => {
  const key = STATUS_LABEL[status] ? status : 'todo';
  const t = toneStyle(toneOf(key));
  return { bg: t.bg, color: t.color, label: STATUS_LABEL[key] };
};

export default function ProjectDetail() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useSession();
  const { members = [], activeMembers = [] } = usePeople();
  const { projects = [], meetings = [] } = useWork();
  const { unreadChats = {} } = useChatState();
  const { saveProject, subscribeTasks, saveTask, deleteTask, leaveProject, saveTemplate } = useActions();
  // Tasks | Events | Chat | Resources. In the URL (?tab=chat) so Telegram's
  // "Open chat" lands on it.
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = ['events', 'chat', 'resources'].includes(searchParams.get('tab')) ? searchParams.get('tab') : 'tasks';
  // ?task=<id> (tasks tab) scrolls to and flashes a task; ?msg=<id> (chat tab) opens the chat at a message.
  const setTab = (t, extra = {}) => setSearchParams({ ...(t === 'tasks' ? {} : { tab: t }), ...extra }, { replace: true });
  const focusTask = tab === 'tasks' ? searchParams.get('task') : null;
  const focusMsg = tab === 'chat' ? searchParams.get('msg') : null;
  const [flashTask, setFlashTask] = useState('');
  const { confirm, notify, promptText } = useNotify();

  const project = useMemo(() => projects.find((p) => String(p.id) === String(projectId)), [projects, projectId]);
  // An old archived project isn't among the recent ones: load history to find it.
  const historyReady = useHistory(!project);

  const [tasks, setTasks] = useState([]);
  const [draggedTaskId, setDraggedTaskId] = useState(null);
  const [draggedOverCol, setDraggedOverCol] = useState(null);

  // Task Modal
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [savingTask, setSavingTask] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskStatus, setTaskStatus] = useState('todo');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [taskDue, setTaskDue] = useState(''); // YYYY-MM-DD; drives the Telegram "due tomorrow" reminder
  const [taskFromMessage, setTaskFromMessage] = useState(''); // the chat message a new task was made from
  const [taskSteps, setTaskSteps] = useState([]); // the checklist being edited: [{ id, text, done }]
  const [newStep, setNewStep] = useState('');
  // Board: older done tasks behind "Show N older"; which cards have their checklist open.
  const [showAllDone, setShowAllDone] = useState(false);
  const [openSteps, setOpenSteps] = useState({}); // { [taskId]: false } = collapsed; open by default
  const [stepDraft, setStepDraft] = useState({ taskId: null, text: '' }); // "Add a step" on a card

  // Manual Progress Override Modal/State
  const [editingProgress, setEditingProgress] = useState(false);
  const [manualProgress, setManualProgress] = useState(0);


  useEffect(() => {
    if (!projectId) return;
    const unsub = subscribeTasks(projectId, (list) => {
      setTasks(list);
    });
    return () => {
      if (unsub) unsub();
    };
    // subscribeTasks is a stable context callback; re-subscribe only when the project changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // ?task=<id>: once the board has it, scroll to it and flash it.
  useEffect(() => {
    if (!focusTask || !tasks.some((t) => String(t.id) === String(focusTask))) return undefined;
    const raf = requestAnimationFrame(() => document.getElementById(`task-${focusTask}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    setFlashTask(String(focusTask));
    setTab('tasks');
    const t = setTimeout(() => setFlashTask(''), 2000);
    return () => { cancelAnimationFrame(raf); clearTimeout(t); };
  }, [focusTask, tasks]); // eslint-disable-line react-hooks/exhaustive-deps

  // Update project progress automatically when tasks change — unless the admin
  // is editing it right now, or has pinned a manual override (progressManual).
  // Without the manual guard, a manual value was recomputed away the moment the
  // effect re-ran, so the override never stuck for projects that have tasks.
  useEffect(() => {
    if (!project || tasks.length === 0 || editingProgress || project.progressManual) return;
    const autoProgress = progressFromTasks(tasks);
    if (project.progress !== autoProgress) {
      saveProject({ ...project, progress: autoProgress }, { silent: true });
    }
    // saveProject is a stable context callback; deriving progress from tasks/project only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, project, editingProgress]);

  if (!project && !historyReady) return <LoadingPast>Loading project…</LoadingPast>;
  if (!project) {
    return (
      <div className="admin-page animate-fade-in" style={{ padding: '48px', textAlign: 'center', maxWidth: '800px', margin: '0 auto' }}>
        <div className="glass-panel" style={{ padding: '48px', borderRadius: 'var(--radius-lg)' }}>
          <LuCircleAlert style={{ fontSize: '3rem', color: 'var(--color-urgent)', marginBottom: '16px' }} />
          <h2 style={{ margin: '0 0 12px', color: 'var(--text-primary)' }}>Project not found</h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '24px' }}>
            The project you are looking for does not exist or you do not have permission to view it.
          </p>
          <button
            onClick={() => navigate('/app/projects')}
            className="btn-primary"
            style={{ padding: '10px 20px', borderRadius: 'var(--radius-md)', background: 'var(--accent-start)', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          >
            <LuArrowLeft /> Back to projects
          </button>
        </div>
      </div>
    );
  }

  // Admin, or a party to the project. Shared logic in ../utils/permissions.
  const isAssignedToUser = canAccess(project, currentUser);

  if (!isAssignedToUser) {
    return (
      <div style={{ padding: '48px 24px', textAlign: 'center', minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ background: 'var(--bg-card)', padding: '40px', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-md)', maxWidth: '440px', border: '1px solid var(--border-subtle)' }}>
          <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'var(--danger-bg)', color: 'var(--danger)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', fontSize: '28px' }}>
            <LuLock aria-hidden="true" />
          </div>
          <h2 className="ui-detail-title" style={{ marginBottom: '12px' }}>Access denied</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', lineHeight: 1.6, margin: '0 0 24px' }}>
            You do not have permission to view this project because you are not assigned to it.
          </p>
          <button
            onClick={() => navigate('/app/projects')}
            className="btn-primary"
            style={{ padding: '10px 20px', borderRadius: 'var(--radius-md)', background: 'var(--accent-start)', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          >
            <LuArrowLeft /> Back to projects
          </button>
        </div>
      </div>
    );
  }

  const assignedMembers = activeMembers.filter((m) => (project.assignedMembers || []).includes(m.id));
  const canEdit = isAssignedToUser;

  const handleOpenNewTask = (defaultStatus = 'todo') => {
    setTaskFromMessage('');
    setEditingTask(null);
    setTaskTitle('');
    setTaskDesc('');
    setTaskStatus(defaultStatus);
    setTaskAssignee(assignedMembers[0]?.id || currentUser?.id || '');
    setTaskDue('');
    setTaskSteps([]);
    setNewStep('');
    setShowTaskModal(true);
  };

  // Chat → "Make a task": the same form, filled in from the message. The task
  // keeps the message id (fromMessage), so the chat can show it became a task.
  const handleTaskFromMessage = (message, authorName) => {
    const text = String(message.text || '').trim();
    const firstLine = text.split('\n').find((l) => l.trim()) || text;
    setEditingTask(null);
    setTaskFromMessage(String(message.id));
    setTaskTitle(firstLine.length > 120 ? `${firstLine.slice(0, 117).trimEnd()}…` : firstLine);
    setTaskDesc(`From the chat${authorName ? ` (${authorName})` : ''}:\n${text}`.slice(0, 2000));
    setTaskStatus('todo');
    setTaskAssignee(assignedMembers.some((m) => String(m.id) === String(message.author)) ? String(message.author) : '');
    setTaskDue('');
    setTaskSteps([]);
    setNewStep('');
    setShowTaskModal(true);
  };

  const handleEditTask = (t) => {
    setTaskFromMessage('');
    setEditingTask(t);
    setTaskTitle(t.title || '');
    setTaskDesc(t.description || '');
    setTaskStatus(t.status || 'todo');
    setTaskAssignee(t.assignedTo || '');
    setTaskDue(t.dueDate || '');
    setTaskSteps(cleanChecklist(t.checklist));
    setNewStep('');
    setShowTaskModal(true);
  };

  const handleSaveTask = async (e) => {
    e.preventDefault();
    // Guard against an empty title and against double-submits while the save
    // is in flight (the button is disabled below, but this is the real guard).
    if (!taskTitle.trim() || savingTask) return;
    // A step still typed in the "Add a step" box counts too.
    const checklist = cleanChecklist(newStep.trim() ? [...taskSteps, { id: stepId(), text: newStep, done: false }] : taskSteps);

    const newTask = {
      id: editingTask ? editingTask.id : 'task-' + Date.now(),
      title: taskTitle.trim(),
      description: taskDesc.trim(),
      status: taskStatus,
      assignedTo: taskAssignee,
      // Empty = no due date: explicit undefined deletes it from the stored task.
      dueDate: taskDue || undefined,
      order: editingTask ? (editingTask.order || 1) : tasks.length + 1,
      createdAt: editingTask ? (editingTask.createdAt || new Date().toISOString()) : new Date().toISOString(),
      // No steps = no field (undefined deletes one the task had).
      checklist: checklist.length ? checklist : undefined,
      ...(!editingTask && taskFromMessage ? { fromMessage: taskFromMessage } : {}),
    };
    // A new due date (or assignee) is a new reminder to send: clear the
    // server's "already reminded" stamp, as meetings do on reschedule.
    if (editingTask && editingTask.dueReminderSentAt
      && ((editingTask.dueDate || '') !== (taskDue || '') || (editingTask.assignedTo || '') !== (taskAssignee || ''))) {
      newTask.dueReminderSentAt = undefined;
    }

    setSavingTask(true);
    try {
      // base = the task as the form opened it: only changed fields are written.
      await saveTask(projectId, newTask, editingTask ? { base: editingTask } : undefined);
      setShowTaskModal(false);
      if (!editingTask && taskFromMessage) notify(`Task added to the board${taskAssignee ? ` for ${getMemberName(taskAssignee)}` : ''}.`, 'success');
    } finally {
      setSavingTask(false);
    }
  };

  // Tick a step on the card. Only the checklist is written (base = the task as shown).
  const handleToggleStep = (t, id) => {
    if (!canEdit) return;
    const next = { ...t, checklist: toggleStep(cleanChecklist(t.checklist), id) };
    // Show the tick at once; the listener brings the saved version back.
    setTasks((list) => list.map((x) => (x.id === t.id ? next : x)));
    saveTask(projectId, next, { base: t }).catch(() => setTasks((list) => list.map((x) => (x.id === t.id ? t : x))));
  };

  // "Add a step" on the card itself: saved at once, the box stays open for the next one.
  const handleAddStepOnCard = (t) => {
    const text = stepDraft.text.trim();
    if (!canEdit || !text) return;
    const current = cleanChecklist(t.checklist);
    if (current.length >= MAX_STEPS) return;
    const next = { ...t, checklist: [...current, { id: stepId(), text: text.slice(0, MAX_STEP_CHARS), done: false }] };
    setTasks((list) => list.map((x) => (x.id === t.id ? next : x)));
    setOpenSteps((o) => ({ ...o, [t.id]: true }));
    setStepDraft({ taskId: t.id, text: '' });
    saveTask(projectId, next, { base: t }).catch(() => setTasks((list) => list.map((x) => (x.id === t.id ? t : x))));
  };

  const addStep = () => {
    const text = newStep.trim();
    if (!text || taskSteps.length >= MAX_STEPS) return;
    setTaskSteps((list) => [...list, { id: stepId(), text: text.slice(0, MAX_STEP_CHARS), done: false }]);
    setNewStep('');
  };

  const handleDeleteTask = async (t) => {
    const ok = await confirm({
      title: 'Delete task?',
      message: `“${t.title}” will be permanently deleted.`,
      confirmText: 'Delete',
      tone: 'danger',
    });
    if (ok) await deleteTask(projectId, t.id);
  };

  const handleDrop = async (e, targetStatus) => {
    e.preventDefault();
    setDraggedOverCol(null);
    if (!draggedTaskId) return;

    const task = tasks.find((t) => String(t.id) === String(draggedTaskId));
    if (task && task.status !== targetStatus) {
      const updatedTask = { ...task, status: targetStatus };
      await saveTask(projectId, updatedTask, { base: task });
    }
    setDraggedTaskId(null);
  };

  const handleSaveManualProgress = () => {
    // Pin the value: progressManual stops the auto-calc from overwriting it.
    saveProject(
      { ...project, progress: Math.min(100, Math.max(0, parseInt(manualProgress) || 0)), progressManual: true },
      { silent: true },
    );
    setEditingProgress(false);
  };

  // Revert to task-driven progress: clear the manual pin and recompute now.
  const handleUseAutoProgress = () => {
    const auto = progressFromTasks(tasks) ?? 0;
    saveProject({ ...project, progress: auto, progressManual: false }, { silent: true });
    setEditingProgress(false);
  };

  const getMemberName = (id) => {
    const found = members.find((m) => m.id === id);
    return found ? found.name : 'Unassigned';
  };

  const tasksByColumn = {
    todo: tasks.filter((t) => t?.status === 'todo'),
    'in-progress': tasks.filter((t) => t?.status === 'in-progress'),
    done: tasks.filter((t) => t?.status === 'done'),
  };
  // A ?task= link to an older done task still shows it.
  const doneSplit = splitDone(tasksByColumn.done, { showAll: showAllDone, keepId: focusTask });

  const statusStyle = statusStyleOf((project.status || 'todo').toLowerCase());

  return (
    <div className="admin-page animate-fade-in">
      <Breadcrumb items={[{ label: 'Projects & events', to: '/app/projects' }]} current={project.title || 'Project'} />

      {/* Project Banner Card */}
      <div className="glass-panel" style={{ padding: '28px', borderRadius: 'var(--radius-lg)', marginBottom: '28px', position: 'relative', overflow: 'hidden' }}>
        {/* Gradient accent strip */}
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '5px', background: 'var(--accent-start)' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '16px', marginTop: '6px' }}>
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', flexWrap: 'wrap' }}>
              <Badge tone={priorityTone(project.priority || 'medium')}>{statusLabel(project.priority || 'medium')} priority</Badge>
              <Badge tone={toneOf(project.status || 'todo')}>{statusStyle.label}</Badge>
            </div>
            <h1 className="page-title" style={{ margin: '0 0 6px' }}>{project.title}</h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', maxWidth: '800px', margin: 0, lineHeight: 1.5 }}>
              {project.description}
            </p>
            <SmartGoal project={project} canEdit={canEdit} saveProject={saveProject} promptText={promptText} notify={notify} />
            {/* Actions on their own row — not among the status badges, where they read as badges. */}
            <div className="project-detail-actions">
                {/* Leave: for a member on the team who didn't create it (e.g. joined by mistake). */}
                {(project.assignedMembers || []).includes(currentUser?.uid || currentUser?.id) && project.createdBy !== (currentUser?.uid || currentUser?.id) && (
                  <button
                    onClick={async () => {
                      const ok = await confirm({ title: 'Leave this project?', message: `You'll be removed from “${project.title}”. You can join again any time while it's running.`, confirmText: 'Leave' });
                      if (ok && await leaveProject(project)) { notify('You left the project.', 'success'); navigate('/app/projects'); }
                    }}
                    className="btn-secondary ui-btn-sm"
                  >
                    Leave project
                  </button>
                )}
                {/* Admins: reuse this project's task list next time ("Freshers week"…). */}
                {currentUser?.isAdmin && saveTemplate && (
                  <button
                    onClick={async () => {
                      const t = templateFromProject(project, tasks);
                      const ok = await confirm({
                        title: 'Save as a template?',
                        message: `“${t.name}” with its ${t.tasks.length} task${t.tasks.length === 1 ? '' : 's'} (titles, descriptions, and due dates relative to the project's) becomes a template anyone can start a new project from. Assignees aren't copied.`,
                        confirmText: 'Save template',
                      });
                      if (!ok) return;
                      try { await saveTemplate({ ...t, sourceProjectId: project.id }); notify(`Saved “${t.name}” as a template.`, 'success'); }
                      catch (err) { console.error(err); notify('Could not save the template.', 'error'); }
                    }}
                    title="Save this project's tasks as a reusable template"
                    className="btn-secondary ui-btn-sm"
                  >
                    Save as template
                  </button>
                )}
            </div>
          </div>

          {/* Progress Section */}
          <div className="project-progress-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Progress</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)' }}>{project.progress || 0}%</span>
                {canEdit && (
                  <button
                    onClick={() => { setManualProgress(project.progress || 0); setEditingProgress(!editingProgress); }}
                    title="Set the progress by hand" aria-label="Set the progress by hand"
                    style={{ background: 'none', border: 'none', color: 'var(--accent-text)', cursor: 'pointer', padding: '2px', fontSize: '0.85rem' }}
                  >
                    <LuPencil />
                  </button>
                )}
              </div>
            </div>

            {editingProgress ? (
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '8px' }}>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={manualProgress}
                  onChange={(e) => setManualProgress(e.target.value)}
                  style={{ width: '70px', padding: '4px 8px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                />
                <button type="button" className="ui-pill-btn is-primary" onClick={handleSaveManualProgress}>
                  Save
                </button>
                {project.progressManual && (
                  <button type="button" className="ui-pill-btn" onClick={handleUseAutoProgress} title="Resume task-based auto progress">
                    Auto
                  </button>
                )}
                <button
                  onClick={() => setEditingProgress(false)}
                  type="button"
                  className="ui-pill-btn"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div style={{ width: '100%', height: '8px', background: 'rgba(0,0,0,0.1)', borderRadius: 'var(--radius-xs)', overflow: 'hidden' }}>
                <div style={{ width: `${project.progress || 0}%`, height: '100%', background: 'var(--accent-start)', transition: 'width 0.3s ease' }} />
              </div>
            )}
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginTop: '6px' }}>
              {project.progressManual ? 'Set by hand — tasks no longer change it.' : 'Follows the tasks: the share that are done.'}
            </span>
          </div>
        </div>

        {/* Footer Meta */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)' }}>
          <div className="project-team-row">
            <span className="project-team-label">
              <LuUsers aria-hidden="true" /> Team ({assignedMembers.length})
            </span>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {assignedMembers.map((m) => (
                <span
                  key={m.id}
                  {...clickable(() => navigate(`/app/profile/${m.id}`, { state: { from: { label: 'Projects', path: '/app/projects' } } }))}
                  className="ui-chip"
                  title={`View ${m.name}'s profile`}
                >
                  <Avatar member={m} size={22} /> {m.name}
                </span>
              ))}
            </div>
          </div>

          {/* Finished: thank the people who did it. */}
          {['done', 'archived'].includes((project.status || '').toLowerCase()) && assignedMembers.some((m) => m.id !== currentUser?.id) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', width: '100%' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>🙏 Thank the team:</span>
              {assignedMembers.filter((m) => m.id !== currentUser?.id).map((m) => (
                <ThankButton key={m.id} member={m} kind="projects" itemId={project.id} itemTitle={project.title} compact label={`🙏 ${givenName(m.name)}`} />
              ))}
            </div>
          )}

          {project.dueDate && (
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
              <LuCalendar style={{ color: 'var(--accent-text)' }} aria-hidden="true" /> Due <span style={{ color: 'var(--text-primary)' }}>{formatDate(project.dueDate)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Tasks | Events | Chat | Resources */}
      <Tabs label="Project sections" value={tab} onChange={setTab} tabs={[
        { value: 'tasks', label: 'Tasks', icon: <LuKanban size={14} /> },
        { value: 'events', label: 'Events', icon: <LuCalendarDays size={14} /> },
        { value: 'chat', label: 'Chat', icon: <LuMessageCircle size={14} />, ...(() => { const u = tab !== 'chat' && unreadChats[chatKey('projects', project.id)]; return typeof u === 'number' ? { badge: u } : { dot: !!u }; })() },
        { value: 'resources', label: `Resources${Array.isArray(project.resources) && project.resources.length > 0 ? ` (${project.resources.length})` : ''}`, icon: <LuLink size={14} /> },
      ]} />

      {tab === 'events' ? (
        <ProjectEvents project={project} />
      ) : tab === 'chat' ? (
        <ChatPanel kind="projects" item={project} fill tasks={tasks}
          onMakeTask={canEdit ? handleTaskFromMessage : undefined} onOpenTasks={(taskId) => setTab('tasks', taskId ? { task: taskId } : {})}
          focusMessage={focusMsg} onFocused={() => setTab('chat')} />
      ) : tab === 'resources' ? (
        <ProjectResources project={project} canEdit={canEdit} />
      ) : (
      <>
      {/* Kanban Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h2 className="ui-section-title is-lg" style={{ margin: 0 }}>Tasks</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: '4px 0 0' }}>
            Drag a task between columns to change its status; progress updates itself.
          </p>
        </div>
        {canEdit && (
          <button
            onClick={() => handleOpenNewTask('todo')}
            className="btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', borderRadius: 'var(--radius-md)', background: 'var(--accent-start)', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer', boxShadow: '0 4px 12px rgba(156, 27, 47, 0.2)' }}
          >
            <LuPlus /> Add task
          </button>
        )}
      </div>

      {/* Task Kanban Columns */}
      <div className="task-board">
        {taskColumns.map((col) => {
          const colTasks = tasksByColumn[col.key] || [];
          const isOver = draggedOverCol === col.key;

          return (
            <div
              key={col.key}
              onDragOver={(e) => e.preventDefault()}
              onDragEnter={(e) => { e.preventDefault(); setDraggedOverCol(col.key); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDraggedOverCol(null); }}
              onDrop={(e) => handleDrop(e, col.key)}
              className="glass-panel"
              style={{
                padding: '16px',
                borderRadius: 'var(--radius-lg)',
                minHeight: '480px',
                background: isOver ? 'var(--accent-soft)' : 'var(--bg-secondary)',
                border: isOver ? '2px dashed var(--accent-start)' : '1px solid var(--border-subtle)',
                transition: 'all 0.2s ease',
              }}
            >
              {/* Column Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', paddingBottom: '12px', borderBottom: '2px solid var(--border-subtle)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '1rem', color: 'var(--text-primary)' }}>
                  <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: col.color, display: 'inline-block' }} />
                  {col.label}
                </div>
                <span className="ui-count">{colTasks.length}</span>
              </div>

              {/* Task Cards */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: col.key === 'done' ? '8px' : '12px' }}>
                {(col.key === 'done' ? doneSplit.shown : colTasks).map((t) => {
                  const isDone = col.key === 'done';
                  const who = t.assignedTo && members.find((m) => m.id === t.assignedTo);
                  const personStyle = { display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: isDone ? '0.75rem' : '0.78rem', fontWeight: 600, color: isDone ? 'var(--text-secondary)' : 'var(--text-primary)', minWidth: 0 };
                  const personInner = <>{t.assignedTo && <Avatar member={who || { name: getMemberName(t.assignedTo) }} size={isDone ? 18 : 22} />}{t.assignedTo ? getMemberName(t.assignedTo) : 'Unassigned'}</>;
                  const person = who
                    ? <Link to={`/app/profile/${encodeURIComponent(who.id)}`} state={{ from: { label: project.title || 'Project', path: `/app/projects/${project.id}` } }} style={{ ...personStyle, textDecoration: 'none' }} onClick={(e) => e.stopPropagation()}>{personInner}</Link>
                    : <span style={personStyle}>{personInner}</span>;
                  const steps = checklistProgress(t.checklist);
                  const addingStep = stepDraft.taskId === t.id;
                  const editButtons = canEdit && (
                    <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                      {!isDone && steps.total === 0 && !addingStep && (
                        <button type="button" className="card-action-btn" onClick={(e) => { e.stopPropagation(); setStepDraft({ taskId: t.id, text: '' }); }} aria-label={`Add a checklist to ${t.title}`} title="Add a checklist">
                          <LuListChecks size={14} />
                        </button>
                      )}
                      <button type="button" className="card-action-btn" onClick={(e) => { e.stopPropagation(); handleEditTask(t); }} aria-label={`Edit task ${t.title}`} title="Edit task">
                        <LuPencil size={14} />
                      </button>
                      <button type="button" className="card-action-btn hover-danger" onClick={(e) => { e.stopPropagation(); handleDeleteTask(t); }} aria-label={`Delete task ${t.title}`} title="Delete task">
                        <LuTrash2 size={14} />
                      </button>
                    </div>
                  );
                  const dragProps = {
                    id: `task-${t.id}`,
                    'data-flash': flashTask === String(t.id) ? 'true' : undefined,
                    // Not while typing a step on it, so selecting text doesn't start a drag.
                    draggable: canEdit && !addingStep,
                    onDragStart: (e) => { e.dataTransfer.setData('text/plain', t.id); setDraggedTaskId(t.id); },
                    onDragEnd: () => setDraggedTaskId(null),
                  };

                  // Done: a quiet one-line card — what was done, by whom, and a thank-you.
                  if (isDone) {
                    return (
                      <div key={t.id} {...dragProps} className="task-card is-done" style={{ cursor: canEdit ? 'grab' : 'default' }}>
                        <div className="task-card-head">
                          <LuCircleCheck size={16} className="task-done-icon" aria-hidden="true" />
                          <span className="task-done-title">{t.title}</span>
                          {editButtons}
                        </div>
                        <div className="task-card-foot">
                          {person}
                          {t.assignedTo && <ThankButton member={who} kind="tasks" itemId={taskItemId(project.id, t.id)} itemTitle={t.title} compact />}
                        </div>
                      </div>
                    );
                  }

                  const stepsOpen = openSteps[t.id] !== false;
                  return (
                    <div key={t.id} {...dragProps} className="task-card" style={{ borderLeft: `4px solid ${col.color}`, cursor: canEdit ? 'grab' : 'default' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '8px' }}>
                        <h4 className="ui-item-title">{t.title}</h4>
                        {editButtons}
                      </div>

                      {t.description && (
                        <p style={{ margin: '0 0 12px', fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                          {t.description}
                        </p>
                      )}
                      {/* Checklist: small steps inside the task; tick them right here. */}
                      {(steps.total > 0 || addingStep) && (
                        <div className="task-steps">
                          {steps.total > 0 && <button type="button" className="task-steps-toggle" aria-expanded={stepsOpen}
                            onClick={(e) => { e.stopPropagation(); setOpenSteps((o) => ({ ...o, [t.id]: !stepsOpen })); }}>
                            <LuListChecks size={14} aria-hidden="true" />
                            <span>{steps.done} of {steps.total} steps</span>
                            <span className="task-steps-bar" aria-hidden="true"><span style={{ width: `${Math.round((steps.done / steps.total) * 100)}%` }} /></span>
                            <LuChevronDown size={14} className="task-steps-chevron" aria-hidden="true" />
                          </button>}
                          {(stepsOpen || steps.total === 0) && (
                            <ul className="task-steps-list">
                              {cleanChecklist(t.checklist).map((s) => (
                                <li key={s.id} className={s.done ? 'is-done' : undefined}>
                                  <label>
                                    <input type="checkbox" checked={s.done} disabled={!canEdit}
                                      onChange={() => handleToggleStep(t, s.id)} />
                                    <span>{s.text}</span>
                                  </label>
                                </li>
                              ))}
                              {canEdit && steps.total < MAX_STEPS && (
                                <li className="task-steps-new">
                                  {addingStep ? (
                                    <form onSubmit={(e) => { e.preventDefault(); handleAddStepOnCard(t); }}>
                                      <input type="text" className="form-input" autoFocus value={stepDraft.text} maxLength={MAX_STEP_CHARS}
                                        placeholder="New step, then Enter" aria-label={`New step for ${t.title}`}
                                        onChange={(e) => setStepDraft({ taskId: t.id, text: e.target.value })}
                                        onKeyDown={(e) => { if (e.key === 'Escape') setStepDraft({ taskId: null, text: '' }); }}
                                        onBlur={() => { if (!stepDraft.text.trim()) setStepDraft({ taskId: null, text: '' }); }} />
                                      <button type="submit" className="ui-pill-btn is-primary" disabled={!stepDraft.text.trim()}>Add</button>
                                    </form>
                                  ) : (
                                    <button type="button" className="ui-link task-steps-add-link" onClick={(e) => { e.stopPropagation(); setStepDraft({ taskId: t.id, text: '' }); }}>
                                      <LuPlus size={12} aria-hidden="true" /> Add a step
                                    </button>
                                  )}
                                </li>
                              )}
                            </ul>
                          )}
                        </div>
                      )}
                      {/* Where it came from: a chat message, or a meeting's action item. */}
                      {t.fromMessage && (
                        <button type="button" className="ui-link task-source" onClick={() => setTab('chat', { msg: t.fromMessage })}>
                          <LuMessageCircle size={12} aria-hidden="true" /> From the chat
                        </button>
                      )}
                      {t.fromMeeting?.id && meetings.some((m) => m && String(m.id) === String(t.fromMeeting.id)) && (
                        <Link className="ui-link task-source" to={`/app/meetings?open=${encodeURIComponent(t.fromMeeting.id)}`}>
                          <LuClock size={12} aria-hidden="true" /> From the meeting “{t.fromMeeting.title || 'Meeting'}”
                        </Link>
                      )}

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '8px', borderTop: '1px solid var(--border-subtle)' }}>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {t.dueDate ? `Due ${formatDate(t.dueDate)}` : ''}
                        </span>
                        {person}
                      </div>
                    </div>
                  );
                })}

                {col.key === 'done' && (doneSplit.hidden.length > 0 || showAllDone) && colTasks.length > DONE_SHOWN && (
                  <button type="button" className="ui-link task-done-more" onClick={() => setShowAllDone((v) => !v)}>
                    {showAllDone ? 'Show fewer' : `Show ${doneSplit.hidden.length} older`}
                  </button>
                )}

                {colTasks.length === 0 && (
                  <div style={{ padding: '32px 16px', textAlign: 'center', border: '1px dashed var(--border-subtle)', borderRadius: 'var(--radius-card)', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    Drop tasks here
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      </>
      )}

      {/* Add / edit task */}
      <Modal isOpen={showTaskModal} onClose={() => !savingTask && setShowTaskModal(false)}
        title={editingTask ? 'Edit task' : 'Add a task'} subtitle={taskFromMessage && !editingTask ? `${project.title} · from a chat message` : project.title}>
        <form onSubmit={handleSaveTask} noValidate className="ui-form">
          <Field label="Title" required>
            <input type="text" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="e.g. Confirm the DJ booking" className="form-input" autoFocus={!editingTask} />
          </Field>
          <FieldRow min={160}>
            <Field label="Assignee" hint="Only people on this project.">
              <select value={taskAssignee} onChange={(e) => setTaskAssignee(e.target.value)} className="form-select">
                <option value="">Unassigned</option>
                {/* Only people on this project — a task can't be assigned to
                    someone who isn't a member of the project it belongs to. */}
                {assignedMembers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                {/* Keep an already-set assignee selectable even if they were
                    later removed from the project (so editing doesn't lose it). */}
                {taskAssignee && !assignedMembers.some((m) => m.id === taskAssignee) && (
                  <option value={taskAssignee}>{getMemberName(taskAssignee)}</option>
                )}
              </select>
            </Field>
            <Field label="Due date" optional hint="The assignee gets a Telegram reminder the day before.">
              <input type="date" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} className="form-input" />
            </Field>
            <Field label="Status">
              <select value={taskStatus} onChange={(e) => setTaskStatus(e.target.value)} className="form-select">
                <option value="todo">To do</option>
                <option value="in-progress">In progress</option>
                <option value="done">Done</option>
              </select>
            </Field>
          </FieldRow>
          <Field label="Details" optional>
            <textarea value={taskDesc} onChange={(e) => setTaskDesc(e.target.value)} placeholder="Contact info, links…" rows={3} className="form-textarea" />
          </Field>
          <Field label="Checklist" optional hint="Small steps inside this task. Ticking them doesn’t change the project’s progress.">
            {taskSteps.length > 0 && (
              <ul className="task-steps-edit">
                {taskSteps.map((s, i) => (
                  <li key={s.id}>
                    <input type="checkbox" checked={s.done} aria-label={`Step ${i + 1} done`}
                      onChange={() => setTaskSteps((list) => toggleStep(list, s.id))} />
                    <input type="text" className="form-input" value={s.text} maxLength={MAX_STEP_CHARS} aria-label={`Step ${i + 1}`}
                      onChange={(e) => { const text = e.target.value; setTaskSteps((list) => list.map((x) => (x.id === s.id ? { ...x, text } : x))); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
                    <button type="button" className="card-action-btn hover-danger" aria-label={`Remove step ${i + 1}`}
                      onClick={() => setTaskSteps((list) => list.filter((x) => x.id !== s.id))}>
                      <LuX size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {taskSteps.length < MAX_STEPS && (
              <div className="task-steps-add">
                <input type="text" className="form-input" value={newStep} maxLength={MAX_STEP_CHARS} placeholder="e.g. Get three quotes"
                  aria-label="New step" onChange={(e) => setNewStep(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addStep(); } }} />
                <button type="button" className="btn-secondary" onClick={addStep} disabled={!newStep.trim()}>
                  <LuPlus size={14} aria-hidden="true" /> Add step
                </button>
              </div>
            )}
          </Field>
          <div className="ui-form-actions">
            <button type="button" className="btn-secondary" onClick={() => setShowTaskModal(false)} disabled={savingTask}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={savingTask || !taskTitle.trim()}>
              {savingTask ? 'Saving…' : (editingTask ? 'Save task' : 'Add task')}
            </button>
          </div>
        </form>
      </Modal>

    </div>
  );
}
