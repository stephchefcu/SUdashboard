import { useState, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { LuSearch, LuPlus, LuTriangleAlert, LuArchive, LuRotateCcw } from 'react-icons/lu';
import ProjectCard from '../components/ProjectCard';
import { chatKey } from '../utils/chat';
import { tasksFromTemplate, templateSummary } from '../utils/templates';
import Modal from '../components/Modal';
import { useData } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { canAccess, isMine as isPartyMine, canApproveProposal as canApproveProposalOf, needsApproval } from '../utils/permissions';
import MoreDetails from '../components/MoreDetails';
import PageHeader from '../components/PageHeader';

const priorities = ['All', 'urgent', 'high', 'medium', 'low'];

export default function Projects() {
  const { members, activeMembers = [], projects, saveProject: saveProjectCtx, deleteProject: delProjectCtx, joinProject, currentUser, unreadChats = {}, templates = [], saveTask, settings = {} } = useData();
  const { notify } = useNotify();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [filterPriority, setFilterPriority] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState('active');
  // 'all' | 'mine' — default to the user's own projects; ?scope=all (used by
  // Telegram links to open projects) starts on All Projects instead.
  const [scope, setScope] = useState(() => (searchParams.get('scope') === 'all' ? 'all' : 'mine'));

  // Modals & Form State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [form, setForm] = useState({});
  const [memberSearch, setMemberSearch] = useState('');

  const resetForm = () => { setForm({}); setMemberSearch(''); };

  const openAdd = () => {
    setEditingItem(null);
    resetForm();
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setEditingItem(item);
    setMemberSearch('');
    setForm({
      ...item,
      assignedMembers: Array.isArray(item.assignedMembers) ? item.assignedMembers : []
    });
    setModalOpen(true);
  };

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  // Members filtered by the picker search box (name / role / department).
  const memberOptions = useMemo(() => {
    const list = activeMembers;
    const q = memberSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((m) => m && (
      (m.name || '').toLowerCase().includes(q) ||
      (m.role || '').toLowerCase().includes(q) ||
      (m.department || '').toLowerCase().includes(q)
    ));
  }, [activeMembers, memberSearch]);

  // Assign every member of the current user's department in one click.
  const assignMyDepartment = () => {
    const dept = currentUser?.department;
    if (!dept) return;
    const deptIds = activeMembers
      .filter((m) => m && m.department === dept)
      .map((m) => m.id);
    const current = Array.isArray(form.assignedMembers) ? form.assignedMembers : [];
    handleChange('assignedMembers', Array.from(new Set([...current, ...deptIds])));
  };

  const generateId = (prefix) => `${prefix}-${Date.now()}`;

  // Admin, or a party to the project (creator / proposer / routed manager /
  // assignee). Shared, unit-tested logic lives in ../utils/permissions.
  const isUserAssigned = useCallback((p) => canAccess(p, currentUser), [currentUser]);

  // "My Projects" = the user is personally involved. Unlike isUserAssigned this
  // does NOT treat an admin as a party to everything, so the admin's "My
  // Projects" tab shows only their own.
  const isMine = useCallback((p) => isPartyMine(p, currentUser), [currentUser]);

  // A member's new project is a proposal — unless an admin switched project
  // approval off (Settings → Approvals); then it goes live straight away.
  const isProposer = !!currentUser && !currentUser.isAdmin && needsApproval(settings, 'projects');

  const handleJoin = async (p) => {
    if (await joinProject(p)) notify(`You joined “${p.title || 'the project'}” 🎉`, 'success');
  };

  const handleSave = async () => {
    if (!(form.title || '').trim()) return; // the button is disabled too
    // templateId is a form-only choice, never stored on the project.
    const { templateId, ...formFields } = form;
    const template = !editingItem && templateId ? templates.find((t) => t.id === templateId) : null;
    let assigned = Array.isArray(form.assignedMembers) ? [...form.assignedMembers] : [];
    if (currentUser && !currentUser.isAdmin && currentUser.id && !assigned.includes(currentUser.id)) {
      assigned.push(currentUser.id);
    }
    const base = {
      ...formFields,
      id: editingItem ? editingItem.id : generateId('project'),
      priority: form.priority || 'medium',
      progress: parseInt(form.progress) || 0,
      assignedMembers: assigned,
      createdBy: editingItem ? (editingItem.createdBy || currentUser?.id || null) : (currentUser?.id || null),
      createdAt: form.createdAt || new Date().toISOString().split('T')[0],
    };

    let project;
    if (editingItem) {
      // Editing preserves the existing status (including 'proposed').
      project = { ...base, status: form.status || editingItem.status || 'todo' };
    } else if (isProposer) {
      // A member's new project is a proposal routed to their manager (reportsTo).
      project = {
        ...base,
        status: 'proposed',
        progress: 0,
        proposedBy: currentUser.id,
        proposedTo: currentUser.reportsTo || null,
      };
    } else if (!currentUser?.isAdmin) {
      // Approval switched off: a member's project starts running at once, in
      // their own name and routed to nobody (what the rules allow).
      const { proposedTo: _pt, ...rest } = base;
      project = { ...rest, status: 'todo', proposedBy: currentUser.id, createdBy: currentUser.id };
    } else {
      // Admins create active projects directly.
      project = { ...base, status: form.status || 'todo' };
    }

    // base = the copy the form opened with: only fields changed in the form are
    // written, so an approval or edit made meanwhile isn't reverted.
    setModalOpen(false);
    resetForm();
    await saveProjectCtx(project, editingItem ? { base: editingItem } : undefined);
    // From a template: add its tasks once the project exists (the tasks rule
    // reads the project to check who may write them).
    if (template) {
      const newTasks = tasksFromTemplate(template, project, (i) => `${generateId('task')}-${i}`);
      try {
        for (const t of newTasks) await saveTask(project.id, t); // eslint-disable-line no-await-in-loop
        notify(`Created “${project.title || 'project'}” with ${newTasks.length} task${newTasks.length === 1 ? '' : 's'} from “${template.name}”.`, 'success');
      } catch (err) {
        console.error('template tasks failed:', err);
        notify('The project was created, but some template tasks could not be added.', 'error');
      }
    }
  };

  const handleApproveProposal = (p) => saveProjectCtx({ ...p, status: 'todo' });
  const handleDenyProposal = (p) => saveProjectCtx({ ...p, status: 'denied' });
  const canApproveProposal = (p) => canApproveProposalOf(p, currentUser);


  const handleDelete = () => {
    if (!deleteConfirm) return;
    delProjectCtx(deleteConfirm);
    setDeleteConfirm(null);
  };

  const archivedCount = useMemo(() => {
    const safeProjects = Array.isArray(projects) ? projects : [];
    return safeProjects.filter((p) => p && (p.status || '').toLowerCase() === 'archived').length;
  }, [projects]);

  const filtered = useMemo(() => {
    const safeProjects = Array.isArray(projects) ? projects : [];
    return safeProjects.filter((p) => {
      if (!p) return false;
      const pStatus = (p.status || 'todo').toLowerCase();
      // Proposals and denied drafts are visible only to the people involved.
      // Every other project is visible to all members (the project's own detail
      // page still gates who can open the task board).
      if ((pStatus === 'proposed' || pStatus === 'denied') && !isUserAssigned(p)) return false;
      // "My Projects" scope: only projects the user is personally involved in.
      if (scope === 'mine' && !isMine(p)) return false;
      const isArchived = pStatus === 'archived';
      if (viewMode === 'active' && isArchived) return false;
      if (viewMode === 'archived' && !isArchived) return false;

      const pPriority = (p.priority || 'medium').toLowerCase();
      const matchesPriority = filterPriority === 'All' || pPriority === filterPriority.toLowerCase();
      const matchesStatus = filterStatus === 'All' || pStatus === filterStatus.toLowerCase();
      const matchesSearch = (p.title || '').toLowerCase().includes(search.toLowerCase());
      return matchesPriority && matchesStatus && matchesSearch;
    });
  }, [projects, filterPriority, filterStatus, search, viewMode, scope, isUserAssigned, isMine]);

  return (
    <div>
      <PageHeader
        title="Projects"
        subtitle="Track and manage all Student Union Team projects and initiatives. Click any card to view its task board."
        actions={viewMode === 'active' && currentUser && (
          <button onClick={openAdd} className="btn-primary"><LuPlus /> {isProposer ? 'Propose Project' : 'Add Project'}</button>
        )}
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)', marginBottom: 'var(--space-lg)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-md)' }}>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="team-filters">
              {priorities.map((p) => (
                <button
                  key={p}
                  className={`filter-btn ${filterPriority === p ? 'active' : ''}`}
                  onClick={() => setFilterPriority(p)}
                >
                  {p === 'All' ? 'All Priorities' : p.charAt(0).toUpperCase() + p.slice(1)}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.82rem', fontWeight: 600 }}
              >
                <option value="All">All Statuses</option>
                <option value="todo">To Do</option>
                <option value="in-progress">In Progress</option>
                <option value="done">Done</option>
              </select>
            </div>
          </div>

        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-md)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-md)', flexWrap: 'wrap' }}>
            {/* My / All Projects scope (personal view first) */}
            <div className="view-toggle" style={{ margin: 0 }}>
              <button className={`view-toggle-btn ${scope === 'mine' ? 'active' : ''}`} onClick={() => setScope('mine')}>My Projects</button>
              <button className={`view-toggle-btn ${scope === 'all' ? 'active' : ''}`} onClick={() => setScope('all')}>All Projects</button>
            </div>

            <button
              onClick={() => setViewMode(viewMode === 'active' ? 'archived' : 'active')}
              className="btn-secondary"
              style={{
                padding: '8px 16px',
                borderRadius: '6px',
                fontWeight: 500,
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)'
              }}
            >
              {viewMode === 'active' ? (
                <><LuArchive /> Archive ({archivedCount})</>
              ) : (
                <><LuRotateCcw /> Active Board</>
              )}
            </button>
          </div>

          <div className="search-input" style={{ flexGrow: 1, maxWidth: '400px' }}>
            <LuSearch />
            <input
              type="text"
              placeholder="Search projects..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: '100%' }}
            />
          </div>
        </div>
      </div>

      {viewMode === 'archived' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 'var(--space-md)' }}>
          {filtered.map((project) => (
            <div key={project.id} style={{ position: 'relative' }}>
              <ProjectCard
                project={project}
                members={members}
                onDelete={currentUser?.isAdmin || project.assignedMembers?.includes(currentUser?.id) ? setDeleteConfirm : undefined}
                onStatusChange={(currentUser?.isAdmin || project.assignedMembers?.includes(currentUser?.id)) ? (p, newStatus) => {
                  const newProgress = newStatus === 'done' ? 100 : (newStatus === 'in-progress' ? Math.max(50, p.progress || 50) : (newStatus === 'todo' ? 0 : (p.progress || 0)));
                  saveProjectCtx({ ...p, status: newStatus, progress: newProgress });
                } : undefined}
                onClick={isUserAssigned(project) ? () => navigate(`/app/projects/${project.id}`) : undefined}
                locked={!isUserAssigned(project)}
              />
              <div style={{ padding: '10px 16px', background: 'var(--bg-secondary)', borderTop: '1px solid var(--border-subtle)', borderBottomLeftRadius: '10px', borderBottomRightRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '-8px' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>Archived</span>
                {(currentUser?.isAdmin || project.assignedMembers?.includes(currentUser?.id)) && (
                  <button
                    onClick={() => saveProjectCtx({ ...project, status: 'todo' })}
                    style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '6px', padding: '6px 12px', fontSize: '0.78rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', color: 'var(--text-primary)' }}
                  >
                    <LuRotateCcw size={14} /> Restore Project
                  </button>
                )}
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="empty-state" style={{ gridColumn: '1 / -1', padding: 'var(--space-xl) 0', textAlign: 'center' }}>
              <p style={{ color: 'var(--text-secondary)' }}>No archived projects found.</p>
            </div>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '20px' }}>
          {filtered.map((project) => {
            const proposed = (project.status || '').toLowerCase() === 'proposed';
            const canManage = currentUser?.isAdmin || project.assignedMembers?.includes(currentUser?.id) || project.proposedBy === currentUser?.id;
            const canApprove = canApproveProposal(project);
            const canOpen = isUserAssigned(project);
            // Self-service Join: any running project the user isn't on yet.
            const canJoin = ['todo', 'in-progress'].includes((project.status || '').toLowerCase()) && !isMine(project);
            return (
            <ProjectCard
              key={project.id}
              project={project}
              members={members}
              onEdit={canManage ? openEdit : undefined}
              onDelete={canManage ? setDeleteConfirm : undefined}
              onArchive={!proposed && canManage ? (p) => saveProjectCtx({ ...p, status: 'archived' }) : undefined}
              onStatusChange={!proposed && canManage ? (p, newStatus) => {
                const newProgress = newStatus === 'done' ? 100 : (newStatus === 'in-progress' ? Math.max(50, p.progress || 50) : (newStatus === 'todo' ? 0 : (p.progress || 0)));
                saveProjectCtx({ ...p, status: newStatus, progress: newProgress });
              } : undefined}
              onApprove={proposed && canApprove ? handleApproveProposal : undefined}
              onDeny={proposed && canApprove ? handleDenyProposal : undefined}
              onJoin={canJoin ? handleJoin : undefined}
              // New chat messages: open straight on the Chat tab.
              unreadChat={canOpen && !!unreadChats[chatKey('projects', project.id)]}
              onClick={canOpen ? () => navigate(`/app/projects/${project.id}${unreadChats[chatKey('projects', project.id)] ? '?tab=chat' : ''}`) : undefined}
              locked={!canOpen}
            />
            );
          })}
          {filtered.length === 0 && (
            <div className="empty-state" style={{ gridColumn: '1 / -1', padding: '64px 0', textAlign: 'center', background: 'var(--bg-secondary)', borderRadius: '12px' }}>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
                {scope === 'mine' ? "You're not on any projects yet." : 'No active projects match your filters.'}
              </p>
              {scope === 'mine' && (
                <button className="btn-primary" style={{ marginTop: '12px' }} onClick={() => setScope('all')}>
                  Browse all projects to join one
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Project Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => { setModalOpen(false); resetForm(); }}
        title={`${editingItem ? 'Edit' : 'Add'} Project`}
      >
        <div className="modal-body">
          {isProposer && !editingItem && (
            <div style={{ background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.3)', color: '#92400e', padding: '10px 14px', borderRadius: '8px', fontSize: '0.82rem', fontWeight: 600, marginBottom: '14px' }}>
              This will be sent to your manager{currentUser?.reportsTo ? '' : ' / an admin'} for approval before it becomes an active project.
            </div>
          )}
          {!editingItem && templates.length > 0 && (
            <div className="form-group">
              <label>Start from a template <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(optional)</span></label>
              <select className="form-select" value={form.templateId || ''} onChange={(e) => {
                const t = templates.find((x) => x.id === e.target.value);
                setForm((f) => ({ ...f, templateId: e.target.value, ...(t && !f.title ? { title: t.name } : {}), ...(t && !f.description && t.description ? { description: t.description } : {}) }));
              }}>
                <option value="">— Blank project —</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({templateSummary(t)})</option>)}
              </select>
            </div>
          )}
          <div className="form-group">
            <label>Title</label>
            <input className="form-input" value={form.title || ''} onChange={(e) => handleChange('title', e.target.value)} placeholder="Project title" />
          </div>
          <MoreDetails open={!!editingItem}>
          <div className="form-group">
            <label>Description</label>
            <textarea className="form-textarea" value={form.description || ''} onChange={(e) => handleChange('description', e.target.value)} placeholder="Brief description..." />
          </div>
          <div className="form-row">
            {currentUser?.isAdmin && (
              <div className="form-group">
                <label>Status</label>
                <select className="form-select" value={form.status || 'todo'} onChange={(e) => handleChange('status', e.target.value)}>
                  <option value="todo">To Do</option>
                  <option value="in-progress">In Progress</option>
                  <option value="done">Done</option>
                </select>
              </div>
            )}
            <div className="form-group">
              <label>Priority</label>
              <select className="form-select" value={form.priority || 'medium'} onChange={(e) => handleChange('priority', e.target.value)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Due Date</label>
              <input className="form-input" type="date" value={form.dueDate || ''} onChange={(e) => handleChange('dueDate', e.target.value)} />
            </div>
            <div className="form-group">
              <label>Progress (%)</label>
              <input className="form-input" type="number" min="0" max="100" value={form.progress ?? 0} onChange={(e) => handleChange('progress', e.target.value)} />
            </div>
          </div>
          <div className="form-group">
            <label>Assigned Members {Array.isArray(form.assignedMembers) && form.assignedMembers.length > 0 && (
              <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>({form.assignedMembers.length} selected)</span>
            )}</label>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                className="form-input"
                placeholder="Search members by name, role, or department..."
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                style={{ flex: 1, minWidth: '200px', margin: 0 }}
              />
              {currentUser?.department && (
                <button
                  type="button"
                  onClick={assignMyDepartment}
                  style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid var(--accent-start)', background: 'rgba(156,27,47,0.06)', color: 'var(--accent-start)', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
                  title={`Assign everyone in ${currentUser.department}`}
                >
                  + My Department
                </button>
              )}
              {Array.isArray(form.assignedMembers) && form.assignedMembers.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleChange('assignedMembers', [])}
                  style={{ padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}
                >
                  Clear
                </button>
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', padding: '10px', background: 'var(--bg-secondary)', borderRadius: '6px', border: '1px solid var(--border-subtle)', maxHeight: '180px', overflowY: 'auto' }}>
              {activeMembers.length === 0 && <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No team members available.</span>}
              {activeMembers.length > 0 && memberOptions.length === 0 && (
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No members match “{memberSearch}”.</span>
              )}
              {memberOptions.map((m) => {
                const assignedList = Array.isArray(form.assignedMembers) ? form.assignedMembers : [];
                const isSelected = assignedList.includes(m.id);
                return (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() => {
                      const newList = isSelected
                        ? assignedList.filter((id) => id !== m.id)
                        : [...assignedList, m.id];
                      handleChange('assignedMembers', newList);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 12px',
                      borderRadius: '20px',
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      border: isSelected ? '1px solid var(--accent-start)' : '1px solid var(--border-color)',
                      background: isSelected ? 'var(--accent-start)' : 'var(--bg-primary)',
                      color: isSelected ? '#ffffff' : 'var(--text-primary)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span>{m.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
          </MoreDetails>
          <div className="form-actions">
            <button className="btn-secondary" onClick={() => { setModalOpen(false); resetForm(); }}>Cancel</button>
            <button className="btn-primary" onClick={handleSave} disabled={!(form.title || '').trim()}>
              {editingItem ? 'Save Changes' : (isProposer ? 'Submit Proposal' : 'Add Project')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deleteConfirm}
        onClose={() => setDeleteConfirm(null)}
        title="Confirm Delete"
      >
        <div className="confirm-dialog">
          <div className="confirm-dialog-icon"><LuTriangleAlert /></div>
          <h3>Are you sure?</h3>
          <p>
            This will permanently delete <strong>{deleteConfirm?.title || 'this project'}</strong>.
            This action cannot be undone.
          </p>
          <div className="form-actions" style={{ justifyContent: 'center' }}>
            <button className="btn-secondary" onClick={() => setDeleteConfirm(null)}>Cancel</button>
            <button className="btn-danger" onClick={handleDelete}>Delete</button>
          </div>
        </div>
      </Modal>

    </div>
  );
}
