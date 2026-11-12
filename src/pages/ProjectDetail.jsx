import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { clickable, formatDate } from '../utils/helpers';
import { canAccess } from '../utils/permissions';
import ChatPanel from '../components/ChatPanel';
import ProjectResources from '../components/ProjectResources';
import ProjectEvents from '../components/ProjectEvents';
import ThankButton from '../components/ThankButton';
import { taskItemId } from '../utils/kudos';
import { templateFromProject } from '../utils/templates';
import { chatKey } from '../utils/chat';
import {
  LuArrowLeft,
  LuPlus,
  LuPencil,
  LuTrash2,
  LuCalendar,
  LuUsers,
  LuCircleAlert,
  LuMessageCircle,
  LuKanban,
  LuLink,
  LuCalendarDays,
} from 'react-icons/lu';

const taskColumns = [
  { key: 'todo', label: 'To Do', color: '#3b82f6' },
  { key: 'in-progress', label: 'In Progress', color: '#f59e0b' },
  { key: 'done', label: 'Done', color: '#10b981' },
];

const statusStyles = {
  'todo': { bg: 'rgba(59,130,246,0.12)', color: '#2563eb', label: 'To Do' },
  'in-progress': { bg: 'rgba(245,158,11,0.15)', color: '#b45309', label: 'In Progress' },
  'done': { bg: 'rgba(16,185,129,0.15)', color: '#047857', label: 'Done' },
  'archived': { bg: 'rgba(100,116,139,0.15)', color: '#475569', label: 'Archived' },
  'proposed': { bg: 'rgba(245,158,11,0.15)', color: '#b45309', label: 'Proposed' },
  'denied': { bg: 'rgba(239,68,68,0.15)', color: '#b91c1c', label: 'Denied' },
};

const priorityStyles = {
  urgent: { bg: 'rgba(156,27,47,0.12)', color: '#9c1b2f' },
  high: { bg: 'rgba(184,29,51,0.12)', color: '#b81d33' },
  medium: { bg: 'rgba(239,68,68,0.10)', color: '#ef4444' },
  low: { bg: 'rgba(148,163,184,0.18)', color: '#475569' },
};

export default function ProjectDetail() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { projects = [], members = [], activeMembers = [], currentUser, saveProject, subscribeTasks, saveTask, deleteTask, leaveProject, unreadChats = {}, saveTemplate } = useData();
  // Tasks | Events | Chat | Resources. In the URL (?tab=chat) so Telegram's
  // "Open chat" lands on it.
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = ['events', 'chat', 'resources'].includes(searchParams.get('tab')) ? searchParams.get('tab') : 'tasks';
  const setTab = (t) => setSearchParams(t === 'tasks' ? {} : { tab: t }, { replace: true });
  const { confirm, notify } = useNotify();

  const project = useMemo(() => projects.find((p) => String(p.id) === String(projectId)), [projects, projectId]);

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

  // Update project progress automatically when tasks change — unless the admin
  // is editing it right now, or has pinned a manual override (progressManual).
  // Without the manual guard, a manual value was recomputed away the moment the
  // effect re-ran, so the override never stuck for projects that have tasks.
  useEffect(() => {
    if (!project || tasks.length === 0 || editingProgress || project.progressManual) return;
    const doneCount = tasks.filter((t) => t.status === 'done').length;
    const autoProgress = Math.round((doneCount / tasks.length) * 100);
    if (project.progress !== autoProgress) {
      saveProject({ ...project, progress: autoProgress }, { silent: true });
    }
    // saveProject is a stable context callback; deriving progress from tasks/project only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, project, editingProgress]);

  if (!project) {
    return (
      <div className="admin-page animate-fade-in" style={{ padding: '48px', textAlign: 'center', maxWidth: '800px', margin: '0 auto' }}>
        <div className="glass-panel" style={{ padding: '48px', borderRadius: '16px' }}>
          <LuCircleAlert style={{ fontSize: '3rem', color: 'var(--color-urgent)', marginBottom: '16px' }} />
          <h2 style={{ margin: '0 0 12px', color: 'var(--text-primary)' }}>Project Not Found</h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '24px' }}>
            The project you are looking for does not exist or you do not have permission to view it.
          </p>
          <button
            onClick={() => navigate('/app/projects')}
            className="btn-primary"
            style={{ padding: '10px 20px', borderRadius: '8px', background: 'var(--accent-start)', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          >
            <LuArrowLeft /> Back to Projects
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
        <div style={{ background: 'var(--bg-card)', padding: '40px', borderRadius: '16px', boxShadow: 'var(--shadow-md)', maxWidth: '440px', border: '1px solid var(--border-subtle)' }}>
          <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(239,68,68,0.15)', color: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', fontSize: '28px' }}>
            🔒
          </div>
          <h2 style={{ margin: '0 0 12px', color: 'var(--text-primary)', fontSize: '1.5rem', fontWeight: 700 }}>Access Denied</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', lineHeight: 1.6, margin: '0 0 24px' }}>
            You do not have permission to view this project because you are not assigned to it.
          </p>
          <button
            onClick={() => navigate('/app/projects')}
            className="btn-primary"
            style={{ padding: '10px 20px', borderRadius: '8px', background: 'var(--accent-start)', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          >
            <LuArrowLeft /> Back to Projects
          </button>
        </div>
      </div>
    );
  }

  const assignedMembers = activeMembers.filter((m) => (project.assignedMembers || []).includes(m.id));
  const canEdit = isAssignedToUser;

  const handleOpenNewTask = (defaultStatus = 'todo') => {
    setEditingTask(null);
    setTaskTitle('');
    setTaskDesc('');
    setTaskStatus(defaultStatus);
    setTaskAssignee(assignedMembers[0]?.id || currentUser?.id || '');
    setTaskDue('');
    setShowTaskModal(true);
  };

  const handleEditTask = (t) => {
    setEditingTask(t);
    setTaskTitle(t.title || '');
    setTaskDesc(t.description || '');
    setTaskStatus(t.status || 'todo');
    setTaskAssignee(t.assignedTo || '');
    setTaskDue(t.dueDate || '');
    setShowTaskModal(true);
  };

  const handleSaveTask = async (e) => {
    e.preventDefault();
    // Guard against an empty title and against double-submits while the save
    // is in flight (the button is disabled below, but this is the real guard).
    if (!taskTitle.trim() || savingTask) return;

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
    } finally {
      setSavingTask(false);
    }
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
    const auto = tasks.length ? Math.round((tasks.filter((t) => t.status === 'done').length / tasks.length) * 100) : 0;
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

  const statusStyle = statusStyles[(project.status || 'todo').toLowerCase()] || statusStyles.todo;
  const priorityStyle = priorityStyles[(project.priority || 'medium').toLowerCase()] || priorityStyles.medium;

  return (
    <div className="admin-page animate-fade-in">
      {/* Top Nav */}
      <button
        onClick={() => navigate('/app/projects')}
        style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '0.9rem', padding: 0 }}
      >
        <LuArrowLeft /> Back to Projects Board
      </button>

      {/* Project Banner Card */}
      <div className="glass-panel" style={{ padding: '28px', borderRadius: '16px', marginBottom: '28px', position: 'relative', overflow: 'hidden' }}>
        {/* Gradient accent strip */}
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '5px', background: 'linear-gradient(90deg, var(--accent-start), #ef4444)' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '16px', marginTop: '6px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '5px 12px', borderRadius: '20px', background: priorityStyle.bg, color: priorityStyle.color, textTransform: 'capitalize', letterSpacing: '0.3px' }}>
                {project.priority || 'medium'} priority
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '5px 12px', borderRadius: '20px', background: statusStyle.bg, color: statusStyle.color }}>
                {statusStyle.label}
              </span>
              {/* Leave: for a member on the team who didn't create it (e.g. joined by mistake). */}
              {(project.assignedMembers || []).includes(currentUser?.uid || currentUser?.id) && project.createdBy !== (currentUser?.uid || currentUser?.id) && (
                <button
                  onClick={async () => {
                    const ok = await confirm({ title: 'Leave this project?', message: `You'll be removed from “${project.title}”. You can join again any time while it's running.`, confirmText: 'Leave' });
                    if (ok && await leaveProject(project)) { notify('You left the project.', 'success'); navigate('/app/projects'); }
                  }}
                  style={{ fontSize: '0.72rem', fontWeight: 700, padding: '5px 12px', borderRadius: '20px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-secondary)', cursor: 'pointer' }}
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
                  style={{ fontSize: '0.72rem', fontWeight: 700, padding: '5px 12px', borderRadius: '20px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-secondary)', cursor: 'pointer' }}
                >
                  Save as template
                </button>
              )}
            </div>
            <h1 style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 8px' }}>{project.title}</h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', maxWidth: '800px', margin: 0, lineHeight: 1.5 }}>
              {project.description}
            </p>
          </div>

          {/* Progress Section */}
          <div style={{ minWidth: '240px', background: 'var(--bg-secondary)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Overall Progress</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)' }}>{project.progress || 0}%</span>
                {canEdit && (
                  <button
                    onClick={() => { setManualProgress(project.progress || 0); setEditingProgress(!editingProgress); }}
                    title="Override Progress Manually"
                    style={{ background: 'none', border: 'none', color: 'var(--accent-start)', cursor: 'pointer', padding: '2px', fontSize: '0.85rem' }}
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
                  style={{ width: '70px', padding: '4px 8px', borderRadius: '6px', border: '1px solid var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                />
                <button
                  onClick={handleSaveManualProgress}
                  style={{ padding: '4px 10px', borderRadius: '6px', background: 'var(--accent-start)', color: '#fff', border: 'none', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}
                >
                  Save
                </button>
                {project.progressManual && (
                  <button
                    onClick={handleUseAutoProgress}
                    title="Resume task-based auto progress"
                    style={{ padding: '4px 8px', borderRadius: '6px', background: 'var(--bg-primary)', color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)', fontSize: '0.75rem', cursor: 'pointer' }}
                  >
                    Auto
                  </button>
                )}
                <button
                  onClick={() => setEditingProgress(false)}
                  style={{ padding: '4px 8px', borderRadius: '6px', background: 'var(--bg-primary)', color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)', fontSize: '0.75rem', cursor: 'pointer' }}
                >
                  X
                </button>
              </div>
            ) : (
              <div style={{ width: '100%', height: '8px', background: 'rgba(0,0,0,0.1)', borderRadius: '4px', overflow: 'hidden' }}>
                <div style={{ width: `${project.progress || 0}%`, height: '100%', background: 'var(--accent-start)', transition: 'width 0.3s ease' }} />
              </div>
            )}
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginTop: '6px' }}>
              {project.progressManual ? 'Manually set (task auto-calc paused).' : 'Auto-calculated from task completion ratio.'}
            </span>
          </div>
        </div>

        {/* Footer Meta */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <LuUsers /> Assigned Team ({assignedMembers.length}):
            </span>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {assignedMembers.map((m) => (
                <span
                  key={m.id}
                  {...clickable(() => navigate(`/app/profile/${m.id}`, { state: { from: { label: 'Projects', path: '/app/projects' } } }))}
                  className="hover-card-bg"
                  style={{ fontSize: '0.78rem', padding: '4px 10px', borderRadius: '8px', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontWeight: 500, cursor: 'pointer', border: '1px solid var(--border-subtle)' }}
                  title={`View ${m.name}'s Profile`}
                >
                  {m.name}
                </span>
              ))}
            </div>
          </div>

          {/* Finished: thank the people who did it. */}
          {['done', 'archived'].includes((project.status || '').toLowerCase()) && assignedMembers.some((m) => m.id !== currentUser?.id) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', width: '100%' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>🙏 Thank the team:</span>
              {assignedMembers.filter((m) => m.id !== currentUser?.id).map((m) => (
                <ThankButton key={m.id} member={m} kind="projects" itemId={project.id} itemTitle={project.title} compact label={`🙏 ${String(m.name || '').split(/\s+/)[0]}`} />
              ))}
            </div>
          )}

          {project.dueDate && (
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
              <LuCalendar style={{ color: 'var(--accent-start)' }} /> Due Date: <span style={{ color: 'var(--text-primary)' }}>{project.dueDate}</span>
            </div>
          )}
        </div>
      </div>

      {/* Tasks | Events | Chat | Resources */}
      <div className="view-toggle" role="tablist" style={{ display: 'inline-flex', marginBottom: '20px' }}>
        <button role="tab" aria-selected={tab === 'tasks'} className={`view-toggle-btn ${tab === 'tasks' ? 'active' : ''}`} onClick={() => setTab('tasks')}>
          <LuKanban size={14} /> Tasks
        </button>
        <button role="tab" aria-selected={tab === 'events'} className={`view-toggle-btn ${tab === 'events' ? 'active' : ''}`} onClick={() => setTab('events')}>
          <LuCalendarDays size={14} /> Events
        </button>
        <button role="tab" aria-selected={tab === 'chat'} className={`view-toggle-btn ${tab === 'chat' ? 'active' : ''}`} onClick={() => setTab('chat')}>
          <LuMessageCircle size={14} /> Chat
          {unreadChats[chatKey('projects', project.id)] && tab !== 'chat' && (
            <span aria-label="new messages" style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--accent-start)', marginLeft: '2px' }} />
          )}
        </button>
        <button role="tab" aria-selected={tab === 'resources'} className={`view-toggle-btn ${tab === 'resources' ? 'active' : ''}`} onClick={() => setTab('resources')}>
          <LuLink size={14} /> Resources{Array.isArray(project.resources) && project.resources.length > 0 ? ` (${project.resources.length})` : ''}
        </button>
      </div>

      {tab === 'events' ? (
        <ProjectEvents project={project} />
      ) : tab === 'chat' ? (
        <ChatPanel kind="projects" item={project} height={460} />
      ) : tab === 'resources' ? (
        <ProjectResources project={project} canEdit={canEdit} />
      ) : (
      <>
      {/* Kanban Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>Project Task Board</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: '4px 0 0' }}>
            Drag and drop tasks between columns to update project progress in real time.
          </p>
        </div>
        {canEdit && (
          <button
            onClick={() => handleOpenNewTask('todo')}
            className="btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', borderRadius: '8px', background: 'var(--accent-start)', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer', boxShadow: '0 4px 12px rgba(156, 27, 47, 0.2)' }}
          >
            <LuPlus /> Add Task
          </button>
        )}
      </div>

      {/* Task Kanban Columns */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '20px', alignItems: 'start' }}>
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
                borderRadius: '16px',
                minHeight: '480px',
                background: isOver ? 'rgba(156, 27, 47, 0.05)' : 'var(--bg-secondary)',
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
                <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '2px 8px', borderRadius: '10px', background: 'var(--bg-primary)', color: 'var(--text-secondary)' }}>
                  {colTasks.length}
                </span>
              </div>

              {/* Task Cards */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {colTasks.map((t) => {
                  return (
                    <div
                      key={t.id}
                      draggable={canEdit}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', t.id);
                        setDraggedTaskId(t.id);
                      }}
                      onDragEnd={() => setDraggedTaskId(null)}
                      className="glass-panel"
                      style={{
                        padding: '16px',
                        borderRadius: '12px',
                        background: 'var(--bg-primary)',
                        cursor: 'grab',
                        borderLeft: `4px solid ${col.color}`,
                        boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                        transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '8px' }}>
                        <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.4 }}>{t.title}</h4>
                        {canEdit && (
                          <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                            <button
                              onClick={(e) => { e.stopPropagation(); handleEditTask(t); }}
                              title="Edit Task"
                              style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '2px' }}
                            >
                              <LuPencil size={14} />
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); handleDeleteTask(t); }}
                              title="Delete Task"
                              style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '2px' }}
                            >
                              <LuTrash2 size={14} />
                            </button>
                          </div>
                        )}
                      </div>

                      {t.description && (
                        <p style={{ margin: '0 0 12px', fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                          {t.description}
                        </p>
                      )}

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '8px', borderTop: '1px solid var(--border-subtle)' }}>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {t.dueDate ? `Due ${formatDate(t.dueDate)}` : 'Assignee:'}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          {/* Done: thank whoever did it. */}
                          {col.key === 'done' && t.assignedTo && (
                            <ThankButton member={members.find((m) => m.id === t.assignedTo)} kind="tasks" itemId={taskItemId(project.id, t.id)} itemTitle={t.title} compact />
                          )}
                          <span style={{ fontSize: '0.78rem', fontWeight: 600, padding: '2px 8px', borderRadius: '6px', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
                            {getMemberName(t.assignedTo)}
                          </span>
                        </span>
                      </div>
                    </div>
                  );
                })}

                {colTasks.length === 0 && (
                  <div style={{ padding: '32px 16px', textAlign: 'center', border: '1px dashed var(--border-subtle)', borderRadius: '12px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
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

      {/* Task Modal */}
      {showTaskModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '500px', padding: '28px', borderRadius: '16px', background: 'var(--bg-primary)' }}>
            <h2 style={{ margin: '0 0 20px', fontSize: '1.3rem', color: 'var(--text-primary)' }}>
              {editingTask ? 'Edit Task' : 'Add New Task'}
            </h2>

            <form onSubmit={handleSaveTask} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Task Title *</label>
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="e.g. Confirm DJ Booking"
                  className="form-input"
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Description</label>
                <textarea
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  placeholder="Details, contact info, or steps required..."
                  rows={3}
                  className="form-input"
                  style={{ width: '100%', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Status</label>
                  <select
                    value={taskStatus}
                    onChange={(e) => setTaskStatus(e.target.value)}
                    className="form-input"
                    style={{ width: '100%' }}
                  >
                    <option value="todo">To Do</option>
                    <option value="in-progress">In Progress</option>
                    <option value="done">Done</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Assignee</label>
                  <select
                    value={taskAssignee}
                    onChange={(e) => setTaskAssignee(e.target.value)}
                    className="form-input"
                    style={{ width: '100%' }}
                  >
                    <option value="">Unassigned</option>
                    {/* Only people on this project — a task can't be assigned to
                        someone who isn't a member of the project it belongs to. */}
                    {assignedMembers.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                    {/* Keep an already-set assignee selectable even if they were
                        later removed from the project (so editing doesn't lose it). */}
                    {taskAssignee && !assignedMembers.some((m) => m.id === taskAssignee) && (
                      <option value={taskAssignee}>{getMemberName(taskAssignee)}</option>
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                  Due date <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>(optional — the assignee gets a Telegram reminder the day before)</span>
                </label>
                <input type="date" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} className="form-input" style={{ width: '100%' }} />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowTaskModal(false)}
                  style={{ padding: '10px 18px', borderRadius: '8px', background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)', cursor: 'pointer', fontWeight: 600 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={savingTask}
                  style={{ padding: '10px 22px', borderRadius: '8px', background: 'var(--accent-start)', color: '#fff', border: 'none', cursor: savingTask ? 'not-allowed' : 'pointer', fontWeight: 600, opacity: savingTask ? 0.7 : 1 }}
                >
                  {savingTask ? 'Saving…' : (editingTask ? 'Save Task' : 'Add Task')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
