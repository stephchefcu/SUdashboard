import { LuPencil, LuTrash2 } from 'react-icons/lu';

const getInitials = (name) => {
  if (!name) return '??';
  const clean = name.trim();
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

export default function TeamCard({ member, onClick, onEdit, onDelete, onDropMember }) {
  return (
    <div
      className="team-card"
      onClick={() => onClick?.(member)}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', member.id);
        e.currentTarget.classList.add('dragging');
      }}
      onDragEnd={(e) => {
        e.currentTarget.classList.remove('dragging');
      }}
      onDragOver={(e) => {
        e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        const draggedId = e.dataTransfer.getData('text/plain');
        if (draggedId && draggedId !== member.id) {
          onDropMember?.(draggedId, member.id);
        }
      }}
      style={{ position: 'relative', cursor: 'grab' }}
    >
      {(onEdit || onDelete) && (
        <div className="card-actions" style={{ position: 'absolute', top: '8px', right: '8px', display: 'flex', gap: '4px', zIndex: 10 }}>
          {onEdit && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onEdit(member);
              }}
              className="card-action-btn"
              title="Edit"
            >
              <LuPencil style={{ fontSize: '0.8rem' }} />
            </button>
          )}
          {onDelete && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete(member);
              }}
              className="card-action-btn hover-danger"
              title="Delete"
            >
              <LuTrash2 style={{ fontSize: '0.8rem' }} />
            </button>
          )}
        </div>
      )}
      <div
        className="team-card-avatar"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0f172a',
          color: '#ffffff',
          fontWeight: 600,
          fontSize: '1.2rem',
          borderRadius: '50%',
          aspectRatio: '1/1',
          margin: '0 auto var(--space-md)',
          border: '2px solid var(--border-subtle)',
          boxSizing: 'border-box'
        }}
      >
        {getInitials(member.name)}
      </div>
      <h3 className="team-card-name">{member.name}</h3>
      <p className="team-card-role">{member.role}</p>
      <span className="team-card-department">{member.department}</span>
    </div>
  );
}
