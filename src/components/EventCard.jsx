import { LuMapPin, LuPencil, LuTrash2 } from 'react-icons/lu';

const categoryColors = {
  Social: '#9c1b2f',
  Academic: '#9c1b2f',
  Sports: '#9c1b2f',
  Welfare: '#9c1b2f',
  General: '#9c1b2f',
};

export default function EventCard({ event, onEdit, onDelete }) {
  const catColor = categoryColors[event.category] || '#6366f1';

  const formatDateTime = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const attendees = event.attendees ?? 0;
  const maxAttendees = event.maxAttendees ?? 1;
  const pct = Math.min((attendees / maxAttendees) * 100, 100);

  return (
    <div className="event-card" data-category={event.category} style={{ position: 'relative' }}>
      {(onEdit || onDelete) && (
        <div className="card-actions" style={{ position: 'absolute', top: '8px', right: '8px', display: 'flex', gap: '4px', zIndex: 10 }}>
          {onEdit && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onEdit(event);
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
                onDelete(event);
              }}
              className="card-action-btn hover-danger"
              title="Delete"
            >
              <LuTrash2 style={{ fontSize: '0.8rem' }} />
            </button>
          )}
        </div>
      )}

      <div className="event-card-top" style={{ paddingRight: (onEdit || onDelete) ? '55px' : '0px' }}>
        <div className="event-card-date">
          {new Date(event.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
          {event.time && ` · ${event.time}`}
          {event.endTime && ` – ${event.endTime}`}
        </div>
        <span className="event-card-category" style={{ background: catColor }}>
          {event.category}
        </span>
      </div>

      <h3 className="event-card-title">{event.title}</h3>

      {event.location && (
        <div className="event-card-location">
          <LuMapPin />
          <span>{event.location}</span>
        </div>
      )}

      {event.description && (
        <p className="event-card-desc">{event.description}</p>
      )}

      <div className="event-card-attendees">
        <span>
          {attendees} / {maxAttendees} attendees
        </span>
        <div className="event-card-attendees-bar">
          <div
            className="event-card-attendees-fill"
            style={{ width: `${pct}%`, background: catColor }}
          />
        </div>
      </div>
    </div>
  );
}
