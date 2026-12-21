import { useState, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { LuPlus, LuTriangleAlert, LuRotateCcw } from 'react-icons/lu';
import ProjectCard from '../components/ProjectCard';
import { chatKey } from '../utils/chat';
import { tasksFromTemplate, templateSummary } from '../utils/templates';
import { smartFields } from '../utils/smart';
import { openProjectCounts, loadText } from '../utils/workload';
import SmartCheck from '../components/SmartCheck';
import { SmartFields } from '../components/SmartGoal';
import Modal from '../components/Modal';
import { useSession, usePeople, useWork, useChatState, useActions, useHistory } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { canAccess, isMine as isPartyMine, canApproveProposal as canApproveProposalOf, canDeleteProject, needsApproval } from '../utils/permissions';
import MoreDetails from '../components/MoreDetails';
import { FormSection, Field, FieldRow, MemberPicker, Toolbar, Segmented, FilterSelect, SearchBox, PastLink, BackToList, LoadingPast } from '../components/ui';
import PageHeader from '../components/PageHeader';
import DeptRegionFields from '../components/regions/DeptRegionFields';
import { useMyDeptId } from '../hooks/useMyDeptId';
import { useRememberedView } from '../hooks/useRememberedView';

const priorities = ['All', 'urgent', 'high', 'medium', 'low'];

// A status switch on the card changes the status only: progress follows the
// tasks (saveTask, the project page, the nightly heal), so a guessed number here
// ("In progress" = 50%) only made the card disagree with the page. "Done" is
// the one exception: a finished project reads 100%.
const withStatus = (p, status) => (status === 'done' ? { ...p, status, progress: 100 } : { ...p, status });

export default function Projects() {
  const { currentUser } = useSession();
  const { members, activeMembers = [], templates = [], settings = {} } = usePeople();
  const myDeptId = useMyDeptId();
  const { projects } = useWork();
  const { unreadChats = {} } = useChatState();
  const { saveProject: saveProjectCtx, deleteProject: delProjectCtx, joinProject, saveTask } = useActions();
  const { notify } = useNotify();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [filterPriority, setFilterPriority] = useRememberedView('projects:priority', 'All');
  const [filterStatus, setFilterStatus] = useRememberedView('projects:status', 'All');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState('active');
  // 'all' | 'mine' — All first and by default, like every list page (Overview's
  // "My work" already shows your own); ?scope=all (Telegram links, "Join a
  // project") always opens on All. The last choice is remembered
  // (useRememberedView); the URL still wins.
  const [scope, setScope] = useRememberedView('projects:scope', 'all', ['all', 'mine'], searchParams.get('scope') === 'all' ? 'all' : undefined);

  // Modals & Form State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [form, setForm] = useState({});

  const resetForm = () => { setForm({}); };

  const openAdd = () => {
    setEditingItem(null);
    setForm(myDeptId ? { deptId: myDeptId } : {});
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setEditingItem(item);
   
    setForm({
      ...item,
      assignedMembers: Array.isArray(item.assignedMembers) ? item.assignedMembers : []
    });
    setModalOpen(true);
  };

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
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

  // What the SMART check sees: the form, with you on the team as saving adds you.
  // How many open projects each person is already on (a hint in the picker).
  const load = useMemo(() => (modalOpen ? openProjectCounts(projects || [], activeMembers, editingItem?.id) : new Map()),
    [modalOpen, projects, activeMembers, editingItem]);
  const smartPreview = useMemo(() => {
    const team = Array.isArray(form.assignedMembers) ? form.assignedMembers : [];
    const me = currentUser && !currentUser.isAdmin && currentUser.id;
    return { ...form, assignedMembers: me && !team.includes(me) ? [...team, me] : team };
  }, [form, currentUser]);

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
      ...smartFields(form), // goal, target, result, why, start — blanks removed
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

  // Archived projects are loaded only once asked for (useHistory), so the
  // link shows a count only when they're already here.
  const historyReady = useHistory(viewMode === 'archived');
  const archivedCount = useMemo(() => {
    if (!historyReady) return null;
    const safeProjects = Array.isArray(projects) ? projects : [];
    return safeProjects.filter((p) => p && (p.status || '').toLowerCase() === 'archived').length;
  }, [projects, historyReady]);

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
          <button onClick={openAdd} className="btn-primary"><LuPlus /> {isProposer ? 'Propose project' : 'Add project'}</button>
        )}
      />

      <Toolbar search={<SearchBox value={search} onChange={setSearch} placeholder="Search projects…" />}>
        {viewMode === 'archived'
          ? <BackToList onClick={() => setViewMode('active')}>Back to projects</BackToList>
          : <Segmented label="Which projects" value={scope} onChange={setScope} options={[{ value: 'all', label: 'All projects' }, { value: 'mine', label: 'My projects' }]} />}
        <FilterSelect label="Priority" value={filterPriority} onChange={setFilterPriority} allLabel="All priorities"
          options={priorities.filter((p) => p !== 'All').map((p) => ({ value: p, label: p.charAt(0).toUpperCase() + p.slice(1) }))} />
        {viewMode !== 'archived' && (
          <FilterSelect label="Status" value={filterStatus} onChange={setFilterStatus} allLabel="All statuses"
            options={[{ value: 'todo', label: 'To do' }, { value: 'in-progress', label: 'In progress' }, { value: 'done', label: 'Done' }]} />
        )}
      </Toolbar>

      {viewMode === 'archived' && !historyReady ? <LoadingPast>Loading archived projects…</LoadingPast> : viewMode === 'archived' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))', gap: 'var(--space-md)' }}>
          {filtered.map((project) => (
            <div key={project.id} style={{ position: 'relative' }}>
              <ProjectCard
                project={project}
                members={members}
                onDelete={canDeleteProject(project, currentUser) ? setDeleteConfirm : undefined}
                onStatusChange={(currentUser?.isAdmin || project.assignedMembers?.includes(currentUser?.id)) ? (p, newStatus) => {
                  saveProjectCtx(withStatus(p, newStatus));
                } : undefined}
                onClick={isUserAssigned(project) ? () => navigate(`/app/projects/${project.id}`) : undefined}
                locked={!isUserAssigned(project)}
              />
              <div style={{ padding: '10px 16px', background: 'var(--bg-secondary)', borderTop: '1px solid var(--border-subtle)', borderBottomLeftRadius: 'var(--radius-md)', borderBottomRightRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '-8px' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>Archived</span>
                {(currentUser?.isAdmin || project.assignedMembers?.includes(currentUser?.id)) && (
                  <button
                    onClick={() => saveProjectCtx({ ...project, status: 'todo' })}
                    style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', padding: '6px 12px', fontSize: '0.78rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', color: 'var(--text-primary)' }}
                  >
                    <LuRotateCcw size={14} /> Restore project
                  </button>
                )}
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
              <h3>No archived projects</h3>
              <p>Finished projects move here on their own.</p>
            </div>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))', gap: '20px' }}>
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
              onDelete={canDeleteProject(project, currentUser) ? setDeleteConfirm : undefined}
              onArchive={!proposed && canManage ? (p) => saveProjectCtx({ ...p, status: 'archived' }) : undefined}
              onStatusChange={!proposed && canManage ? (p, newStatus) => {
                saveProjectCtx(withStatus(p, newStatus));
              } : undefined}
              onApprove={proposed && canApprove ? handleApproveProposal : undefined}
              onDeny={proposed && canApprove ? handleDenyProposal : undefined}
              onJoin={canJoin ? handleJoin : undefined}
              // New chat messages: open straight on the Chat tab.
              unreadChat={canOpen ? (unreadChats[chatKey('projects', project.id)] || false) : false}
              onClick={canOpen ? () => navigate(`/app/projects/${project.id}${unreadChats[chatKey('projects', project.id)] ? '?tab=chat' : ''}`) : undefined}
              locked={!canOpen}
            />
            );
          })}
          {filtered.length === 0 && (
            <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
              <h3>{scope === 'mine' ? "You're not on any projects yet" : 'No projects match'}</h3>
              <p>{scope === 'mine' ? 'Join one that could use a hand.' : 'Try another filter.'}</p>
              {scope === 'mine' && (
                <button className="btn-primary" style={{ marginTop: '12px' }} onClick={() => setScope('all')}>
                  Browse all projects
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {viewMode !== 'archived' && <PastLink onClick={() => setViewMode('archived')} count={archivedCount}>See archived projects</PastLink>}

      {/* Add / Edit Project Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => { setModalOpen(false); resetForm(); }}
        title={editingItem ? 'Edit project' : isProposer ? 'Propose a project' : 'Add a project'}
      >
        <div className="modal-body ui-form">
          {isProposer && !editingItem && (
            <div className="ui-notice">
              This will be sent to your manager{currentUser?.reportsTo ? '' : ' / an admin'} for approval before it becomes an active project.
            </div>
          )}
          <FormSection title="What">
            {!editingItem && templates.length > 0 && (
              <Field label="Start from a template" optional hint="Adds the template's tasks, with due dates counted back from the project's.">
                <select className="form-select" value={form.templateId || ''} onChange={(e) => {
                  const t = templates.find((x) => x.id === e.target.value);
                  setForm((f) => ({ ...f, templateId: e.target.value, ...(t && !f.title ? { title: t.name } : {}), ...(t && !f.description && t.description ? { description: t.description } : {}) }));
                }}>
                  <option value="">— Blank project —</option>
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({templateSummary(t)})</option>)}
                </select>
              </Field>
            )}
            <Field label="Title" required>
              <input className="form-input" value={form.title || ''} onChange={(e) => handleChange('title', e.target.value)} placeholder="Project title" autoFocus={!editingItem} />
            </Field>
            <DeptRegionFields deptId={form.deptId} regionId={form.regionId} onChange={(v) => setForm((f) => ({ ...f, ...v }))} />
          </FormSection>
          {/* SMART (src/utils/smart.js): all optional — the letters only show what's still open. */}
          <FormSection title="Goal" description="Optional, but it helps: the five letters light up as the goal gets SMART.">
            <SmartCheck project={smartPreview} hints />
            <SmartFields form={form} onChange={handleChange} showResult={!!editingItem} />
          </FormSection>
          <MoreDetails open={!!editingItem} hint="description, priority and the team">
            <FormSection title="Details">
              <Field label="Description" optional>
                <textarea className="form-textarea" rows={3} value={form.description || ''} onChange={(e) => handleChange('description', e.target.value)} placeholder="What the project is about" />
              </Field>
              <FieldRow min={140}>
                {currentUser?.isAdmin && (
                  <Field label="Status">
                    <select className="form-select" value={form.status || 'todo'} onChange={(e) => handleChange('status', e.target.value)}>
                      <option value="todo">To do</option>
                      <option value="in-progress">In progress</option>
                      <option value="done">Done</option>
                    </select>
                  </Field>
                )}
                <Field label="Priority">
                  <select className="form-select" value={form.priority || 'medium'} onChange={(e) => handleChange('priority', e.target.value)}>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </Field>
                <Field label="Progress (%)">
                  <input className="form-input" type="number" min="0" max="100" value={form.progress ?? 0} onChange={(e) => handleChange('progress', e.target.value)} />
                </Field>
              </FieldRow>
            </FormSection>
            <FormSection title="People">
              <MemberPicker label="Team" members={activeMembers} value={form.assignedMembers || []}
                onChange={(ids) => handleChange('assignedMembers', ids)} myDepartment={currentUser?.department}
                hint={(m) => loadText(load.get(m.id))}
                hintNote={load.size > 0 ? 'The number after a name is how many open projects they’re already on.' : ''} />
            </FormSection>
          </MoreDetails>
          <div className="ui-form-actions">
            <button className="btn-secondary" onClick={() => { setModalOpen(false); resetForm(); }}>Cancel</button>
            <button className="btn-primary" onClick={handleSave} disabled={!(form.title || '').trim()}>
              {editingItem ? 'Save changes' : (isProposer ? 'Submit proposal' : 'Add project')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deleteConfirm}
        onClose={() => setDeleteConfirm(null)}
        title="Delete?"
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
