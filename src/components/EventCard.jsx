import { LuMapPin, LuPencil, LuTrash2, LuUsers, LuCircleCheck, LuCircleX, LuArchive, LuFileText } from 'react-icons/lu';
import { categoryColors, getInitials } from '../utils/helpers';

const statusMap = {
  proposed: { bg: 'rgba(245,158,11,0.15)', color: '#b45309', label: 'Proposed' },
  upcoming: { bg: 'rgba(59,130,246,0.15)', color: '#2563eb', label: 'Upcoming' },
  archived: { bg: 'rgba(100,116,139,0.15)', color: '#475569', label: 'Archived' },
  denied: { bg: 'rgba(239,68,68,0.15)', color: '#b91c1c', label: 'Denied' },
  cancelled: { bg: 'rgba(239,68,68,0.15)', color: '#b91c1c', label: 'Cancelled' },
};

const MAX_AVATARS = 4;

export default function EventCard({ event, members = [], onEdit, onDelete, onApprove, onDeny, onFinished, onReport, isGoing = false, onToggleGoing, unreadChat = false, style, onClick }) {
  const catColor = categoryColors[event.category] || '#6366f1';
  const status = (event.status || 'upcoming').toLowerCase();
  const st = statusMap[status] || statusMap.upcoming;
  const isProposed = status === 'proposed';
  const isArchived = status === 'archived';

  const assigned = Array.isArray(event.assignedMembers) ? event.assignedMembers : [];
  const assignedPeople = assigned
    .map((id) => members.find((m) => m && m.id === id))
    .filter(Boolean);
  const proposer = members.find((m) => m && m.id === (event.proposedBy || event.organizer));
  const place = [event.city, event.branch].filter(Boolean).join(' · ') || event.location;
  const goingCount = Array.isArray(event.going) ? event.going.length : 0;

  return (
    <div
      className="event-card"
      data-category={event.category}
      onClick={onClick}
      title={onClick ? 'View event details' : undefined}
      style={{ position: 'relative', cursor: onClick ? 'pointer' : 'default', ...style }}
    >
      {(onEdit || onDelete) && (
        <div className="card-actions" style={{ position: 'absolute', top: '8px', right: '8px', display: 'flex', gap: '4px', zIndex: 10 }}>
          {onEdit && (
            <button onClick={(e) => { e.stopPropagation(); onEdit(event); }} className="card-action-btn" title="Edit">
              <LuPencil style={{ fontSize: '0.8rem' }} />
            </button>
          )}
          {onDelete && (
            <button onClick={(e) => { e.stopPropagation(); onDelete(event); }} className="card-action-btn hover-danger" title="Delete">
              <LuTrash2 style={{ fontSize: '0.8rem' }} />
            </button>
          )}
        </div>
      )}

      <div className="event-card-top" style={{ paddingRight: (onEdit || onDelete) ? '55px' : '0px' }}>
        <div className="event-card-date">
          {event.date && new Date(event.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
          {event.time && ` · ${event.time}`}
          {event.endTime && ` – ${event.endTime}`}
        </div>
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '3px 9px', borderRadius: '12px', background: st.bg, color: st.color }}>
            {st.label}
          </span>
          <span className="event-card-category" style={{ background: catColor }}>
            {event.category || 'General'}
          </span>
        </div>
      </div>

      <h3 className="event-card-title">{event.title || 'Untitled Event'}</h3>
      {unreadChat && <span className="chat-new-chip">💬 New messages</span>}

      {isProposed && proposer && (
        <div style={{ fontSize: '0.75rem', color: '#b45309', fontWeight: 600, marginBottom: '6px' }}>
          Proposed by {proposer.name}
        </div>
      )}
      {event.linkedProjectTitle && (
        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '6px' }}>
          From project: {event.linkedProjectTitle}
        </div>
      )}

      {place && (
        <div className="event-card-location">
          <LuMapPin />
          <span>{place}</span>
        </div>
      )}

      {event.description && (
        <p className="event-card-desc">{event.description}</p>
      )}

      <div className="event-card-attendees" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
          <LuUsers size={14} /> {assignedPeople.length} assigned
        </span>
        <div style={{ display: 'flex' }}>
          {assignedPeople.slice(0, MAX_AVATARS).map((m) => (
            m.avatar ? (
              <img key={m.id} src={m.avatar} alt={m.name} title={m.name}
                style={{ width: '26px', height: '26px', borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--bg-card)', marginLeft: '-8px' }} />
            ) : (
              <div key={m.id} title={m.name}
                style={{ /* theme-allow: dark initials on a fixed light-gradient avatar chip, readable in both themes */ width: '26px', height: '26px', borderRadius: '50%', background: 'linear-gradient(135deg,#f1f5f9,#cbd5e1)', color: '#334155', fontSize: '0.62rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: '2px solid var(--bg-card)', marginLeft: '-8px' }}>
                {getInitials(m.name)}
              </div>
            )
          ))}
          {assignedPeople.length > MAX_AVATARS && (
            <span style={{ marginLeft: '-8px', width: '26px', height: '26px', borderRadius: '50%', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', fontSize: '0.62rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: '2px solid var(--bg-card)' }}>
              +{assignedPeople.length - MAX_AVATARS}
            </span>
          )}
        </div>
      </div>

      {/* Proposal approve/deny (manager / admin) */}
      {isProposed && (onApprove || onDeny) && (
        <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }} onClick={(e) => e.stopPropagation()}>
          {onApprove && (
            <button onClick={(e) => { e.stopPropagation(); onApprove(event); }}
              style={{ flex: 1, padding: '7px 10px', borderRadius: '6px', background: '#10b981', color: '#fff', border: 'none', fontWeight: 650, fontSize: '0.78rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
              <LuCircleCheck size={14} /> Approve
            </button>
          )}
          {onDeny && (
            <button onClick={(e) => { e.stopPropagation(); onDeny(event); }}
              style={{ flex: 1, padding: '7px 10px', borderRadius: '6px', background: 'rgba(239,68,68,0.12)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)', fontWeight: 650, fontSize: '0.78rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
              <LuCircleX size={14} /> Deny
            </button>
          )}
        </div>
      )}

      {/* "I'm going" — the parent passes onToggleGoing only for an event that's on
          and not over yet. The count shows whenever anyone has said yes. */}
      {(onToggleGoing || goingCount > 0) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '12px' }} onClick={(e) => e.stopPropagation()}>
          {onToggleGoing && (
            <button
              onClick={(e) => { e.stopPropagation(); onToggleGoing(event, !isGoing); }}
              aria-pressed={isGoing}
              className={isGoing ? undefined : 'btn-primary'}
              style={isGoing
                ? { flex: 1, padding: '7px 10px', borderRadius: '6px', background: 'rgba(16,185,129,0.12)', color: '#059669', border: '1px solid rgba(16,185,129,0.4)', fontWeight: 650, fontSize: '0.78rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }
                : { flex: 1, padding: '7px 10px', fontSize: '0.78rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}
            >
              <LuCircleCheck size={14} /> {isGoing ? "You're going" : "I'm going"}
            </button>
          )}
          {goingCount > 0 && (
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{goingCount} going</span>
          )}
        </div>
      )}

      {/* Finished -> archive (organizer / admin) */}
      {!isProposed && !isArchived && onFinished && (
        <div style={{ marginTop: '12px' }} onClick={(e) => e.stopPropagation()}>
          <button onClick={(e) => { e.stopPropagation(); onFinished(event); }}
            style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)', fontWeight: 650, fontSize: '0.78rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
            <LuArchive size={14} /> Mark Finished
          </button>
        </div>
      )}

      {/* Finished events: optional completion report (organizer / admin) */}
      {isArchived && onReport && (
        <div style={{ marginTop: '12px' }} onClick={(e) => e.stopPropagation()}>
          <button onClick={(e) => { e.stopPropagation(); onReport(event); }}
            title={event.report ? 'View / edit completion report' : 'Add an optional completion report'}
            style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', background: event.report ? 'rgba(156,27,47,0.08)' : 'var(--bg-secondary)', color: event.report ? 'var(--accent-start)' : 'var(--text-primary)', border: '1px solid var(--border-subtle)', fontWeight: 650, fontSize: '0.78rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
            <LuFileText size={14} /> {event.report ? `Report (${event.report.satisfaction || 0}/10)` : 'Add Report'}
          </button>
        </div>
      )}
    </div>
  );
}
