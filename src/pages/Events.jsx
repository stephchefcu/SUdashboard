import { useState, useMemo } from 'react';
import { LuPlus, LuPencil, LuTrash2, LuTriangleAlert } from 'react-icons/lu';
import Calendar from '../components/Calendar';
import EventCard from '../components/EventCard';
import Modal from '../components/Modal';
import { useData } from '../context/DataContext';
import { generateId } from '../utils/helpers';

export default function Events() {
  const {
    events,
    members = [],
    saveEvent: saveEventCtx,
    deleteEvent: delEventCtx,
    batchUpdateEvents,
    eventTypes = [],
    saveEventType,
    deleteEventType,
    currentUser
  } = useData();

  const [view, setView] = useState('calendar');
  const [filterCat, setFilterCat] = useState('All');
  const [selectedDate, setSelectedDate] = useState(null);

  // Event Modal & Form State
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [deleteEventConfirm, setDeleteEventConfirm] = useState(null);
  const [eventForm, setEventForm] = useState({});

  // Event Types Modal & Form State
  const [eventTypeModalOpen, setEventTypeModalOpen] = useState(false);
  const [editingEventType, setEditingEventType] = useState(null);
  const [eventTypeNameForm, setEventTypeNameForm] = useState('');

  // Conflict warning state hooks
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [conflictingEvents, setConflictingEvents] = useState([]);

  const categories = useMemo(() => {
    const list = Array.isArray(eventTypes) ? eventTypes.map((et) => et.name) : [];
    return ['All', ...list];
  }, [eventTypes]);

  // EVENT CRUD HANDLERS
  const openAddEvent = () => {
    setEditingEvent(null);
    setEventForm({});
    setEventModalOpen(true);
  };

  const openEditEvent = (ev) => {
    setEditingEvent(ev);
    setEventForm({ ...ev });
    setEventModalOpen(true);
  };

  const handleEventFormChange = (field, val) => {
    setEventForm((prev) => ({ ...prev, [field]: val }));
  };

  const handleSaveEvent = () => {
    const event = {
      ...eventForm,
      id: editingEvent ? editingEvent.id : generateId('event'),
      organizer: editingEvent ? editingEvent.organizer : (currentUser?.id || 'admin'),
      attendees: parseInt(eventForm.attendees) || 0,
      maxAttendees: parseInt(eventForm.maxAttendees) || 100,
      category: eventForm.category || 'General',
    };

    // Conflict Check
    const newDate = event.date;
    const newStart = event.time;
    const newEnd = event.endTime;

    if (newDate && newStart && newEnd) {
      const overlaps = events.filter(e => {
        if (!e) return false;
        if (editingEvent && e.id === editingEvent.id) return false;
        if (e.date !== newDate) return false;
        const existingStart = e.time;
        const existingEnd = e.endTime;
        if (existingStart && existingEnd) {
          return (newStart < existingEnd) && (newEnd > existingStart);
        }
        return false;
      });

      if (overlaps.length > 0) {
        setConflictingEvents(overlaps);
        setConflictModalOpen(true);
        return; // Intercept & halt save
      }
    }

    saveEventCtx(event);
    setEventModalOpen(false);
    setEventForm({});
  };

  const forceSaveEvent = () => {
    const event = {
      ...eventForm,
      id: editingEvent ? editingEvent.id : generateId('event'),
      attendees: parseInt(eventForm.attendees) || 0,
      maxAttendees: parseInt(eventForm.maxAttendees) || 100,
      category: eventForm.category || 'General',
    };
    saveEventCtx(event);
    setConflictModalOpen(false);
    setEventModalOpen(false);
    setEventForm({});
    setConflictingEvents([]);
  };

  const handleDeleteEvent = () => {
    if (!deleteEventConfirm) return;
    delEventCtx(deleteEventConfirm);
    setDeleteEventConfirm(null);
  };

  // EVENT TYPE CRUD HANDLERS
  const handleSaveEventType = () => {
    if (!eventTypeNameForm.trim()) return;
    const newName = eventTypeNameForm.trim();

    if (editingEventType && editingEventType.name !== newName) {
      const affectedEvents = events
        .filter((e) => e.category === editingEventType.name)
        .map((e) => ({ ...e, category: newName }));
      if (affectedEvents.length > 0) {
        batchUpdateEvents(affectedEvents);
      }
    }

    const et = {
      id: editingEventType ? editingEventType.id : generateId('et'),
      name: newName
    };
    saveEventType(et);
    setEditingEventType(null);
    setEventTypeNameForm('');
  };

  const handleEditEventType = (et) => {
    setEditingEventType(et);
    setEventTypeNameForm(et.name);
  };

  const handleDeleteEventType = (etId) => {
    const typeToDelete = eventTypes.find((et) => et.id === etId);
    if (typeToDelete) {
      const affectedEvents = events
        .filter((e) => e.category === typeToDelete.name)
        .map((e) => ({ ...e, category: 'General' }));
      if (affectedEvents.length > 0) {
        batchUpdateEvents(affectedEvents);
      }
    }
    deleteEventType(etId);
  };

  const handleDateClick = (date) => {
    setSelectedDate((prev) => {
      if (prev && prev.getTime() === date.getTime()) {
        return null; // toggle clear filter
      }
      return date;
    });
  };

  const filtered = useMemo(() => {
    const safeEvents = Array.isArray(events) ? events : [];
    return safeEvents
      .filter((e) => {
        if (!e) return false;
        const eCat = (e.category || 'General').toLowerCase();
        const matchesCat = filterCat === 'All' || eCat === filterCat.toLowerCase();
        if (!matchesCat) return false;
        
        if (selectedDate) {
          const eDate = new Date(e.date);
          return (
            eDate.getFullYear() === selectedDate.getFullYear() &&
            eDate.getMonth() === selectedDate.getMonth() &&
            eDate.getDate() === selectedDate.getDate()
          );
        }
        return true;
      })
      .sort((a, b) => new Date(a.date) - new Date(b.date));
  }, [events, filterCat, selectedDate]);

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-md)' }}>
        <div>
          <h1>Events</h1>
          <p>Stay up to date with Student Union Team events, socials, and calendar schedules.</p>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-md)', alignItems: 'center' }}>
          {currentUser?.isAdmin && (
            <button
              onClick={() => setEventTypeModalOpen(true)}
              className="btn-manage-depts"
            >
              Manage Event Types
            </button>
          )}
          {currentUser && (
            <button
              onClick={openAddEvent}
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
              <LuPlus /> Add Event
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)', marginBottom: 'var(--space-lg)' }}>
        <div className="team-filters" style={{ margin: 0 }}>
          {categories.map((cat) => (
            <button
              key={cat}
              className={`filter-btn ${filterCat === cat ? 'active' : ''}`}
              onClick={() => setFilterCat(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-md)' }}>
          <div className="view-toggle" style={{ margin: 0 }}>
            <button
              className={`view-toggle-btn ${view === 'calendar' ? 'active' : ''}`}
              onClick={() => setView('calendar')}
            >
              Calendar
            </button>
            <button
              className={`view-toggle-btn ${view === 'list' ? 'active' : ''}`}
              onClick={() => setView('list')}
            >
              List
            </button>
          </div>
        </div>
      </div>

      {view === 'calendar' ? (
        <div className="events-layout">
          <Calendar
            events={filtered}
            onDateClick={handleDateClick}
            selectedDate={selectedDate}
          />
          <div className="events-list">
            {selectedDate && (
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '12px',
                background: '#f8fafc',
                padding: '10px 14px',
                borderRadius: '6px',
                border: '1px solid #e2e8f0',
                fontSize: '0.8rem',
                color: '#334155'
              }}>
                <span>Showing events on <strong>{selectedDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</strong></span>
                <button
                  onClick={() => setSelectedDate(null)}
                  style={{ color: '#ef4444', fontWeight: 600, border: 'none', background: 'none', cursor: 'pointer' }}
                >
                  Clear Filter
                </button>
              </div>
            )}
            {filtered.map((event, i) => (
              <EventCard
                key={event.id}
                event={event}
                onEdit={currentUser?.isAdmin || event.organizer === currentUser?.id ? openEditEvent : undefined}
                onDelete={currentUser?.isAdmin || event.organizer === currentUser?.id ? setDeleteEventConfirm : undefined}
                style={{ animationDelay: `${i * 60}ms` }}
              />
            ))}
            {filtered.length === 0 && (
              <div className="empty-state" style={{ padding: '2rem 0' }}>
                <h3>No events found</h3>
                <p>{selectedDate ? 'There are no events scheduled on this day.' : 'Try changing the category filter.'}</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="events-list">
          {filtered.map((event, i) => (
            <EventCard
              key={event.id}
              event={event}
              onEdit={currentUser?.isAdmin || event.organizer === currentUser?.id ? openEditEvent : undefined}
              onDelete={currentUser?.isAdmin || event.organizer === currentUser?.id ? setDeleteEventConfirm : undefined}
              style={{ animationDelay: `${i * 60}ms` }}
            />
          ))}
          {filtered.length === 0 && (
            <div className="empty-state">
              <h3>No events found</h3>
              <p>Try changing the category filter.</p>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Event Modal */}
      <Modal
        isOpen={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title={`${editingEvent ? 'Edit' : 'Add'} Event`}
      >
        <div className="modal-body">
          <div className="form-group">
            <label>Title</label>
            <input className="form-input" value={eventForm.title || ''} onChange={(e) => handleEventFormChange('title', e.target.value)} placeholder="Event title" />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Date</label>
              <input className="form-input" type="date" value={eventForm.date || ''} onChange={(e) => handleEventFormChange('date', e.target.value)} />
            </div>
            <div className="form-group">
              <label>Category</label>
              <select className="form-select" value={eventForm.category || ''} onChange={(e) => handleEventFormChange('category', e.target.value)}>
                <option value="">Select category</option>
                {eventTypes.map((et) => <option key={et.id} value={et.name}>{et.name}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Start Time</label>
              <input className="form-input" type="time" value={eventForm.time || ''} onChange={(e) => handleEventFormChange('time', e.target.value)} />
            </div>
            <div className="form-group">
              <label>End Time</label>
              <input className="form-input" type="time" value={eventForm.endTime || ''} onChange={(e) => handleEventFormChange('endTime', e.target.value)} />
            </div>
          </div>
          <div className="form-group">
            <label>Location</label>
            <input className="form-input" value={eventForm.location || ''} onChange={(e) => handleEventFormChange('location', e.target.value)} placeholder="Venue name" />
          </div>
          <div className="form-group">
            <label>Description</label>
            <textarea className="form-textarea" value={eventForm.description || ''} onChange={(e) => handleEventFormChange('description', e.target.value)} placeholder="Event description..." />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Current Attendees</label>
              <input className="form-input" type="number" min="0" value={eventForm.attendees ?? 0} onChange={(e) => handleEventFormChange('attendees', e.target.value)} />
            </div>
            <div className="form-group">
              <label>Max Attendees</label>
              <input className="form-input" type="number" min="1" value={eventForm.maxAttendees ?? 100} onChange={(e) => handleEventFormChange('maxAttendees', e.target.value)} />
            </div>
          </div>
          <div className="form-group">
            <label>Organizer</label>
            <select className="form-select" value={eventForm.organizer || ''} onChange={(e) => handleEventFormChange('organizer', e.target.value)}>
              <option value="">Select organizer</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <div className="form-actions">
            <button className="btn-secondary" onClick={() => setEventModalOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={handleSaveEvent}>
              {editingEvent ? 'Save Changes' : 'Add Event'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Event Confirmation Modal */}
      <Modal
        isOpen={!!deleteEventConfirm}
        onClose={() => setDeleteEventConfirm(null)}
        title="Confirm Delete"
      >
        <div className="confirm-dialog">
          <div className="confirm-dialog-icon"><LuTriangleAlert /></div>
          <h3>Are you sure?</h3>
          <p>
            This will permanently delete <strong>{deleteEventConfirm?.title || 'this event'}</strong>.
            This action cannot be undone.
          </p>
          <div className="form-actions" style={{ justifyContent: 'center' }}>
            <button className="btn-secondary" onClick={() => setDeleteEventConfirm(null)}>Cancel</button>
            <button className="btn-danger" onClick={handleDeleteEvent}>Delete</button>
          </div>
        </div>
      </Modal>

      {/* Manage Event Types Modal */}
      <Modal
        isOpen={eventTypeModalOpen}
        onClose={() => { setEventTypeModalOpen(false); setEditingEventType(null); setEventTypeNameForm(''); }}
        title="Manage Event Types"
      >
        <div className="modal-body" style={{ minWidth: '320px' }}>
          <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
            <input
              className="form-input"
              value={eventTypeNameForm}
              onChange={(e) => setEventTypeNameForm(e.target.value)}
              placeholder={editingEventType ? "Update name" : "New event type name"}
              style={{ margin: 0 }}
            />
            <button
              onClick={handleSaveEventType}
              style={{
                background: 'var(--accent-start)',
                color: '#ffffff',
                padding: '0 16px',
                borderRadius: '6px',
                fontWeight: 500,
                fontSize: '0.85rem',
                border: 'none',
                cursor: 'pointer'
              }}
            >
              {editingEventType ? 'Update' : 'Add'}
            </button>
            {editingEventType && (
              <button
                onClick={() => { setEditingEventType(null); setEventTypeNameForm(''); }}
                style={{
                  background: '#f1f5f9',
                  color: '#0f172a',
                  border: '1px solid #cbd5e1',
                  padding: '0 12px',
                  borderRadius: '6px',
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '250px', overflowY: 'auto', paddingRight: '4px' }}>
            {eventTypes.map((et) => (
              <div key={et.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: '6px', background: '#f8fafc' }}>
                <span style={{ fontSize: '0.9rem', fontWeight: 500, color: '#0f172a' }}>{et.name}</span>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    onClick={() => handleEditEventType(et)}
                    style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', color: '#64748b' }}
                    title="Edit"
                  >
                    <LuPencil style={{ fontSize: '0.72rem' }} />
                  </button>
                  <button
                    onClick={() => handleDeleteEventType(et.id)}
                    style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', color: '#64748b' }}
                    title="Delete"
                  >
                    <LuTrash2 style={{ fontSize: '0.72rem' }} />
                  </button>
                </div>
              </div>
            ))}
            {eventTypes.length === 0 && (
              <p style={{ fontSize: '0.8rem', color: '#94a3b8', textAlign: 'center', padding: '12px' }}>No event types found.</p>
            )}
          </div>
        </div>
      </Modal>

      {/* Conflict Warning Modal */}
      <Modal
        isOpen={conflictModalOpen}
        onClose={() => setConflictModalOpen(false)}
        title="Scheduling Conflict Warning"
      >
        <div className="modal-body" style={{ minWidth: '320px', maxWidth: '440px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', textAlign: 'center', padding: '10px 0' }}>
            <div style={{
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              background: 'rgba(156, 27, 47, 0.1)',
              color: 'var(--accent-start)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto',
              fontSize: '1.5rem',
              fontWeight: 700
            }}>
              ⚠️
            </div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>Overlapping Event Detected</h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
              The selected time overlaps with one or more existing events on <strong>{eventForm.date}</strong>.
            </p>
            <div style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '12px', fontSize: '0.82rem', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {conflictingEvents.map(e => (
                <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', marginBottom: '2px' }}>
                  <span style={{ fontWeight: 650, color: 'var(--text-primary)' }}>{e.title}</span>
                  <span style={{ color: 'var(--accent-start)', fontWeight: 600 }}>{e.time} - {e.endTime || 'N/A'}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="form-actions" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginTop: '16px' }}>
            <button
              className="btn-secondary"
              onClick={() => setConflictModalOpen(false)}
              style={{ flex: 1 }}
            >
              Change Time
            </button>
            <button
              className="btn-primary"
              onClick={forceSaveEvent}
              style={{ flex: 1, background: 'var(--accent-start)', color: 'white', border: 'none' }}
            >
              Submit Anyway
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
