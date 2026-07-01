import { LuCalendarDays, LuPencil, LuTrash2, LuArchive } from 'react-icons/lu';

const priorityColors = {
  urgent: '#9c1b2f',
  high: '#b81d33',
  medium: '#ef4444',
  low: '#94a3b8',
};

const MAX_AVATARS = 3;

const getInitials = (name) => {
  if (!name) return '??';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

export default function ProjectCard({ project, members = [], onEdit, onDelete, onArchive }) {
  const assigneesList = project.assignedMembers || project.assignees || [];
  const assignedMembers = members.filter((m) =>
    assigneesList.includes(m.id)
  );
  const visibleMembers = assignedMembers.slice(0, MAX_AVATARS);
  const overflow = assignedMembers.length - MAX_AVATARS;

  const priorityColor =
    priorityColors[project.priority?.toLowerCase()] || '#6366f1';

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
    });
  };



  return (
    <div
      className="project-card"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', project.id);
        e.currentTarget.classList.add('dragging');
      }}
      onDragEnd={(e) => {
        e.currentTarget.classList.remove('dragging');
      }}
      style={{ cursor: 'grab', position: 'relative' }}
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

      <div className="project-card-progress">
        <div
          className="project-card-progress-bar"
          style={{
            width: `${project.progress ?? 0}%`,
            background: priorityColor,
          }}
        />
      </div>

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
