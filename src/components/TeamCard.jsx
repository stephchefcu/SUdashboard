import { LuPencil, LuTrash2, LuArchive, LuArchiveRestore } from 'react-icons/lu';
import { getInitials } from '../utils/helpers';
import { Badge } from './ui';

export default function TeamCard({ member, onClick, onEdit, onArchive, onRestore, onDelete, onDropMember }) {
  const isArchived = (member.status || '').toLowerCase() === 'archived';
  return (
    // The whole card is clickable with a mouse; for keyboards and screen readers the
    // name is the button (a role="button" card would nest the action buttons in it).
    <div
      className="team-card"
      onClick={() => onClick?.(member)}
      title={`View ${member.name || 'member'}'s profile`}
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
      {(onEdit || onArchive || onRestore || onDelete) && (
        <div className="card-actions" style={{ position: 'absolute', top: '8px', right: '8px', display: 'flex', gap: '4px', zIndex: 10 }}>
          {onEdit && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onEdit(member);
              }}
              className="card-action-btn"
              title="Edit"
              aria-label={`Edit ${member.name || 'member'}`}
            >
              <LuPencil style={{ fontSize: '0.8rem' }} />
            </button>
          )}
          {onArchive && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onArchive(member);
              }}
              className="card-action-btn"
              title="Archive (move to former members)"
              aria-label={`Archive ${member.name || 'member'}`}
            >
              <LuArchive style={{ fontSize: '0.8rem' }} />
            </button>
          )}
          {onRestore && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onRestore(member);
              }}
              className="card-action-btn"
              title="Restore to active team"
              aria-label={`Restore ${member.name || 'member'}`}
            >
              <LuArchiveRestore style={{ fontSize: '0.8rem' }} />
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
              aria-label={`Delete ${member.name || 'member'}`}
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
          background: 'var(--accent-soft)',
          color: 'var(--accent-text)',
          fontWeight: 600,
          fontSize: '1.2rem',
          borderRadius: '50%',
          aspectRatio: '1/1',
          margin: '0 auto var(--space-md)',
          border: '2px solid var(--border-subtle)',
          boxSizing: 'border-box',
          overflow: 'hidden'
        }}
      >
        {member.avatar ? (
          <img
            src={member.avatar}
            alt={member.name || 'member'}
            style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
          />
        ) : (
          getInitials(member.name)
        )}
      </div>
      <h3 className="team-card-name">
        <button type="button" className="team-card-link" onClick={(e) => { e.stopPropagation(); onClick?.(member); }}>
          {member.name}
        </button>
      </h3>
      <p className="team-card-role">{member.role}</p>
      <span className="team-card-department">{member.department}</span>
      {isArchived && (
        <div style={{ marginTop: '8px' }}>
          <Badge>Former member</Badge>
        </div>
      )}
      {member.telegram && (
        <div style={{ fontSize: '0.75rem', color: 'var(--telegram)', marginTop: '8px', fontWeight: 600 }}>
          {member.telegram.startsWith('@') ? member.telegram : '@' + member.telegram}
        </div>
      )}
    </div>
  );
}
