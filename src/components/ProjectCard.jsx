import { LuCalendarDays, LuPencil, LuTrash2, LuArchive } from 'react-icons/lu';
import { getInitials, formatDate } from '../utils/helpers';

const priorityColors = {
  urgent: '#9c1b2f',
  high: '#b81d33',
  medium: '#ef4444',
  low: '#94a3b8',
};

const MAX_AVATARS = 3;

export default function ProjectCard({ project, members = [], onEdit, onDelete, onArchive, onStatusChange, onClick }) {
  const assigneesList = project.assignedMembers || project.assignees || [];
  const assignedMembers = members.filter((m) =>
    assigneesList.includes(m.id)
  );
  const visibleMembers = assignedMembers.slice(0, MAX_AVATARS);
  const overflow = assignedMembers.length - MAX_AVATARS;

  const priorityColor =
    priorityColors[project.priority?.toLowerCase()] || '#6366f1';



  return (
    <div
      className="project-card"
      onClick={onClick}
      style={{ cursor: onClick ? 'pointer' : 'default', position: 'relative', transition: 'transform 0.2s ease, box-shadow 0.2s ease' }}
    >
      {(onEdit || onDelete || onArchive) && (
        <div className="card-actions" style={{ position: 'absolute', top: '8px', right: '8px', display: 'flex', gap: '4px', zIndex: 10 }}>
          {onEdit && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onEdit(project);
              }}
              className="card-action-btn"
              title="Edit"
            >
              <LuPencil style={{ fontSize: '0.8rem' }} />
            </button>
          )}
          {onArchive && project?.status !== 'archived' && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onArchive(project);
              }}
              className="card-action-btn"
              title="Archive Project"
            >
              <LuArchive style={{ fontSize: '0.8rem' }} />
            </button>
          )}
          {onDelete && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete(project);
              }}
              className="card-action-btn hover-danger"
              title="Delete"
            >
              <LuTrash2 style={{ fontSize: '0.8rem' }} />
            </button>
          )}
        </div>
      )}

      <div className="project-card-header" style={{ paddingRight: (onEdit || onDelete) ? '55px' : '0px' }}>
        <h3>{project?.title || 'Untitled'}</h3>
        <span
          className="project-card-priority"
          style={{ background: priorityColor }}
        >
          {project?.priority || 'medium'}
        </span>
      </div>

      <p className="project-card-desc">{project?.description || ''}</p>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', marginTop: '12px' }}>
        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Progress</span>
        <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>{Math.round(project.progress ?? 0)}%</span>
      </div>
      <div className="project-card-progress">
        <div
          className="project-card-progress-bar"
          style={{
            width: `${Math.min(100, Math.max(0, project.progress ?? 0))}%`,
            background: priorityColor,
          }}
        />
      </div>

      {/* Quick Status Buttons */}
      {onStatusChange && (
        <div 
          onClick={(e) => e.stopPropagation()} 
          style={{ 
            display: 'grid', 
            gridTemplateColumns: '1fr 1fr 1fr', 
            gap: '6px', 
            margin: '14px 0 10px',
            background: 'var(--bg-secondary)', 
            padding: '5px', 
            borderRadius: '8px',
            border: '1px solid var(--border-subtle)'
          }}
        >
          {['todo', 'in-progress', 'done'].map((st) => {
            const isCurrent = (project?.status || 'todo').toLowerCase() === st;
            const labels = { 'todo': 'To Do', 'in-progress': 'In Progress', 'done': 'Done' };
            const activeColors = { 'todo': '#64748b', 'in-progress': '#3b82f6', 'done': '#10b981' };
            return (
              <button
                key={st}
                onClick={(e) => {
                  e.stopPropagation();
                  onStatusChange(project, st);
                }}
                style={{
                  padding: '6px 4px',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '0.72rem',
                  fontWeight: 650,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  background: isCurrent ? activeColors[st] : 'transparent',
                  color: isCurrent ? '#ffffff' : 'var(--text-secondary)',
                  boxShadow: isCurrent ? '0 1px 3px rgba(0,0,0,0.15)' : 'none',
                  textAlign: 'center'
                }}
              >
                {labels[st]}
              </button>
            );
          })}
        </div>
      )}

      <div className="project-card-footer">
        <div className="project-card-avatars">
          {visibleMembers.map((m) => (
            m.avatar ? (
              <img key={m.id} src={m.avatar} alt={m.name} title={m.name} />
            ) : (
              <div
                key={m.id}
                title={m.name}
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #f1f5f9 0%, #cbd5e1 100%)',
                  color: '#334155',
                  fontSize: '0.68rem',
                  fontWeight: '700',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: '2px solid #ffffff',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.05)',
                  marginRight: '-8px',
                  verticalAlign: 'middle'
                }}
              >
                {getInitials(m.name)}
              </div>
            )
          ))}
          {overflow > 0 && <span className="project-card-overflow">+{overflow}</span>}
        </div>

        {project.dueDate && (
          <span className="project-card-date">
            <LuCalendarDays />
            {formatDate(project.dueDate)}
          </span>
        )}
      </div>


    </div>
  );
}
