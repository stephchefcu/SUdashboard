import { useState, useMemo } from 'react';
import { LuSearch, LuPlus, LuTriangleAlert, LuArchive, LuRotateCcw } from 'react-icons/lu';
import ProjectCard from '../components/ProjectCard';
import Modal from '../components/Modal';
import { useData } from '../context/DataContext';

const columns = [
  { key: 'todo', label: 'To Do', color: 'var(--color-todo)' },
  { key: 'in-progress', label: 'In Progress', color: 'var(--color-in-progress)' },
  { key: 'review', label: 'Review', color: 'var(--color-review)' },
  { key: 'done', label: 'Done', color: 'var(--color-done)' },
];

const priorities = ['All', 'urgent', 'high', 'medium', 'low'];

export default function Projects() {
  const { members, projects, saveProject: saveProjectCtx, deleteProject: delProjectCtx } = useData();
  const [filterPriority, setFilterPriority] = useState('All');
  const [search, setSearch] = useState('');
  const [draggedOverColumn, setDraggedOverColumn] = useState(null);
  const [viewMode, setViewMode] = useState('active');

  // Modals & Form State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [form, setForm] = useState({});

  const resetForm = () => setForm({});

  const openAdd = () => {
    setEditingItem(null);
    resetForm();
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setEditingItem(item);
    setForm({
      ...item,
      assignedMembers: Array.isArray(item.assignedMembers) ? item.assignedMembers : [],
      tags: Array.isArray(item.tags) ? item.tags.join(', ') : item.tags || ''
    });
    setModalOpen(true);
  };

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const generateId = (prefix) => `${prefix}-${Date.now()}`;

  const handleSave = () => {
    const project = {
      ...form,
      id: editingItem ? editingItem.id : generateId('project'),
      status: form.status || 'todo',
      priority: form.priority || 'medium',
      progress: parseInt(form.progress) || 0,
      assignedMembers: Array.isArray(form.assignedMembers) ? form.assignedMembers : [],
      tags: typeof form.tags === 'string'
        ? form.tags.split(',').map((s) => s.trim()).filter(Boolean)
        : form.tags || [],
      createdAt: form.createdAt || new Date().toISOString().split('T')[0],
    };
    saveProjectCtx(project);
    setModalOpen(false);
    resetForm();
  };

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
      const isArchived = (p.status || '').toLowerCase() === 'archived';
      if (viewMode === 'active' && isArchived) return false;
      if (viewMode === 'archived' && !isArchived) return false;

      const pPriority = (p.priority || 'medium').toLowerCase();
      const matchesPriority = filterPriority === 'All' || pPriority === filterPriority.toLowerCase();
      const matchesSearch = (p.title || '').toLowerCase().includes(search.toLowerCase());
      return matchesPriority && matchesSearch;
    });
  }, [projects, filterPriority, search, viewMode]);

  const columnProjects = useMemo(() => {
    const map = { todo: [], 'in-progress': [], review: [], done: [] };
    columns.forEach((col) => {
      map[col.key] = filtered.filter((p) => {
        if (!p) return false;
        let s = (p.status || 'todo').toLowerCase();
        if (s === 'archived') return false;
        if (!['todo', 'in-progress', 'review', 'done'].includes(s)) {
          s = 'todo';
        }
        return s === col.key;
      });
    });
    return map;
  }, [filtered]);

  return (
    <div>
      <div className="page-header">
        <h1>Projects</h1>
        <p>Track and manage all Student Union Team projects and initiatives.</p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)', marginBottom: 'var(--space-lg)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-md)' }}>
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

          {viewMode === 'active' && (
            <button
              onClick={openAdd}
              style={{
                background: 'var(--accent-start)',
                color: '#ffffff',
                padding: '8px 16px',
                borderRadius: '6px',
                fontWeight: 500,
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                border: 'none',
                cursor: 'pointer'
              }}
            >
              <LuPlus /> Add Project
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-md)' }}>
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
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 'var(--space-md)' }}>
          {filtered.map((project) => (
            <div key={project.id} style={{ position: 'relative' }}>
              <ProjectCard
                project={project}
                members={members}
                onDelete={setDeleteConfirm}
              />
              <div style={{ padding: '10px 16px', background: 'var(--bg-secondary)', borderTop: '1px solid var(--border-subtle)', borderBottomLeftRadius: '10px', borderBottomRightRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '-8px' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>Archived</span>
                <button
                  onClick={() => saveProjectCtx({ ...project, status: 'todo' })}
                  style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '6px', padding: '6px 12px', fontSize: '0.78rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', color: 'var(--text-primary)' }}
                >
                  <LuRotateCcw size={14} /> Restore Project
                </button>
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="empty-state" style={{ gridColumn: '1 / -1', padding: 'var(--space-xl) 0' }}>
              <p>No archived projects found.</p>
            </div>
          )}
        </div>
      ) : (
        <div className="kanban-board">
          {columns.map((col) => (
            <div
              className={`kanban-column ${draggedOverColumn === col.key ? 'drag-over' : ''}`}
              key={col.key}
              onDragOver={(e) => e.preventDefault()}
              onDragEnter={(e) => {
                e.preventDefault();
                setDraggedOverColumn(col.key);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) {
                  setDraggedOverColumn(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDraggedOverColumn(null);
                const projectId = e.dataTransfer.getData('text/plain');
                const project = projects.find((p) => p.id === projectId);
                if (project && project.status !== col.key) {
                  let newProgress = project.progress;
                  if (col.key === 'todo') newProgress = 0;
                  else if (col.key === 'in-progress') newProgress = 50;
                  else if (col.key === 'review') newProgress = 75;
                  else if (col.key === 'done') newProgress = 100;
                  saveProjectCtx({ ...project, status: col.key, progress: newProgress });
                }
              }}
            >
              <div className="kanban-column-header">
                <div className="kanban-column-title">
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: col.color, display: 'inline-block' }} />
                  {col.label}
                </div>
                <span className="kanban-column-count">{columnProjects[col.key].length}</span>
              </div>
              <div className="kanban-cards">
                {columnProjects[col.key].map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    members={members}
                    onEdit={openEdit}
                    onDelete={setDeleteConfirm}
                    onArchive={(p) => saveProjectCtx({ ...p, status: 'archived' })}
                  />
                ))}
                {columnProjects[col.key].length === 0 && (
                  <div className="empty-state" style={{ padding: 'var(--space-lg) 0' }}>
                    <p style={{ fontSize: '0.8rem' }}>No projects</p>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Project Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => { setModalOpen(false); resetForm(); }}
        title={`${editingItem ? 'Edit' : 'Add'} Project`}
      >
        <div className="modal-body">
          <div className="form-group">
            <label>Title</label>
            <input className="form-input" value={form.title || ''} onChange={(e) => handleChange('title', e.target.value)} placeholder="Project title" />
          </div>
          <div className="form-group">
            <label>Description</label>
            <textarea className="form-textarea" value={form.description || ''} onChange={(e) => handleChange('description', e.target.value)} placeholder="Brief description..." />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Status</label>
              <select className="form-select" value={form.status || 'todo'} onChange={(e) => handleChange('status', e.target.value)}>
                <option value="todo">To Do</option>
                <option value="in-progress">In Progress</option>
                <option value="review">Review</option>
                <option value="done">Done</option>
              </select>
            </div>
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
            <label>Assigned Members</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', padding: '10px', background: 'var(--bg-secondary)', borderRadius: '6px', border: '1px solid var(--border-subtle)', maxHeight: '160px', overflowY: 'auto' }}>
              {members.length === 0 && <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No team members available.</span>}
              {members.map((m) => {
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
          <div className="form-group">
            <label>Tags (comma-separated)</label>
            <input className="form-input" value={typeof form.tags === 'string' ? form.tags : (form.tags || []).join(', ')} onChange={(e) => handleChange('tags', e.target.value)} placeholder="planning, design, ..." />
          </div>
          <div className="form-actions">
            <button className="btn-secondary" onClick={() => { setModalOpen(false); resetForm(); }}>Cancel</button>
            <button className="btn-primary" onClick={handleSave}>
              {editingItem ? 'Save Changes' : 'Add Project'}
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
