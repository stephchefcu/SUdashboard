import { useState, useMemo, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LuPlus, LuPencil, LuTrash2, LuTriangleAlert } from 'react-icons/lu';
import Calendar from '../components/Calendar';
import EventCard from '../components/EventCard';
import Modal from '../components/Modal';
import { useData } from '../context/DataContext';
import { generateId } from '../utils/helpers';
import { canApproveProposal, needsApproval } from '../utils/permissions';
import MoreDetails from '../components/MoreDetails';
import PageHeader from '../components/PageHeader';
import ChatPanel from '../components/ChatPanel';
import ThankButton from '../components/ThankButton';
import { chatKey } from '../utils/chat';

// A single label/value row in the event details modal. Renders nothing when the
// value is empty, so the grid only shows what the event actually has.
function Detail({ label, value }) {
  if (value === undefined || value === null || value === '' || value === '—') return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>{label}</span>
      <span style={{ fontSize: '0.85rem', color: 'var(--text-primary)', fontWeight: 500, wordBreak: 'break-word' }}>{value}</span>
    </div>
  );
}

const eventStatusLabels = {
  proposed: 'Proposed', upcoming: 'Upcoming', archived: 'Archived', denied: 'Denied', cancelled: 'Cancelled',
};

export default function Events() {
  const {
    events,
    members = [],
    activeMembers = [],
    projects = [],
    settings = {},
    saveEvent: saveEventCtx,
    deleteEvent: delEventCtx,
    batchUpdateEvents,
    eventTypes = [],
    saveEventType,
    deleteEventType,
    setGoing,
    currentUser,
    unreadChats = {},
  } = useData();

  const [view, setView] = useState('list'); // 'list' | 'calendar'
  // 'all' | 'mine' | 'archived'. Defaults to ALL: events are for everyone to
  // attend, and "mine" (events you organize / are assigned to) left a regular
  // member looking at an empty page with nothing to say "I'm going" to.
  const [scope, setScope] = useState('all');
  const [filterCat, setFilterCat] = useState('All');
  const [filterBranch, setFilterBranch] = useState('All'); // 'All' | a branch name
  const [selectedDate, setSelectedDate] = useState(null);
  const [detailEvent, setDetailEvent] = useState(null); // event shown in the details modal
  // The open event as it is NOW (e.g. after tapping "I'm going" inside it).
  const liveDetail = detailEvent ? ((events || []).find((e) => e && e.id === detailEvent.id) || detailEvent) : null;
  // /app/events?chat=<id> (Telegram's "Open chat") opens that event at its chat.
  const [searchParams, setSearchParams] = useSearchParams();
  // ?open=<id> (the bot's "Open in dashboard") opens that event's details.
  const chatParam = searchParams.get('chat');
  const openParam = searchParams.get('open');
  const [focusChat, setFocusChat] = useState(false);
  const chatRef = useRef(null);
  useEffect(() => {
    const wanted = chatParam || openParam;
    if (!wanted) return;
    const ev = (events || []).find((e) => e && String(e.id) === wanted);
    if (!ev) return;
    setDetailEvent(ev);
    if (chatParam) setFocusChat(true);
    setSearchParams({}, { replace: true });
  }, [chatParam, openParam, events, setSearchParams]);
  useEffect(() => {
    if (detailEvent && focusChat && chatRef.current) {
      chatRef.current.scrollIntoView({ block: 'start', behavior: 'smooth' });
      setFocusChat(false);
    }
  }, [detailEvent, focusChat]);

  // Event Modal & Form State
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [deleteEventConfirm, setDeleteEventConfirm] = useState(null);
  const [eventForm, setEventForm] = useState({});
  const [memberSearch, setMemberSearch] = useState('');

  // Event Types Modal & Form State
  const [eventTypeModalOpen, setEventTypeModalOpen] = useState(false);
  const [editingEventType, setEditingEventType] = useState(null);
  const [eventTypeNameForm, setEventTypeNameForm] = useState('');

  // Conflict warning state hooks
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [conflictingEvents, setConflictingEvents] = useState([]);
  const [pendingEvent, setPendingEvent] = useState(null);

  const categories = useMemo(() => {
    const list = Array.isArray(eventTypes) ? eventTypes.map((et) => et.name) : [];
    return ['All', ...list];
  }, [eventTypes]);

  const cityOptions = useMemo(() => {
    const fromSettings = settings?.registration?.cities || settings?.cities || [];
    return fromSettings.length ? fromSettings : ['Tashkent', 'Samarkand', 'Bukhara', 'Namangan', 'Andijan', 'Fergana', 'Nukus', 'Khiva'];
  }, [settings]);

  const branchOptions = useMemo(() => {
    const fromSettings = settings?.registration?.branches || settings?.branches || [];
    return fromSettings.length ? fromSettings : ['Main Campus', 'North Campus', 'South Campus', 'City Center Campus', 'Online / Remote'];
  }, [settings]);

  // Projects the current user can turn into an event.
  const myProjects = useMemo(() => {
    return (Array.isArray(projects) ? projects : []).filter((p) => p && (
      currentUser?.isAdmin ||
      p.createdBy === currentUser?.id ||
      p.proposedBy === currentUser?.id ||
      (Array.isArray(p.assignedMembers) && p.assignedMembers.includes(currentUser?.id))
    ));
  }, [projects, currentUser]);

  // Members filtered by the assigned-picker search box.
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

  // EVENT CRUD HANDLERS
  const closeEventModal = () => { setEventModalOpen(false); setEventForm({}); setMemberSearch(''); };

  const openAddEvent = () => {
    setEditingEvent(null);
    setEventForm({ assignedMembers: currentUser?.id ? [currentUser.id] : [] });
    setMemberSearch('');
    setEventModalOpen(true);
  };

  const openEditEvent = (ev) => {
    setEditingEvent(ev);
    setEventForm({ ...ev, assignedMembers: Array.isArray(ev.assignedMembers) ? ev.assignedMembers : [] });
    setMemberSearch('');
    setEventModalOpen(true);
  };

  const handleEventFormChange = (field, val) => {
    setEventForm((prev) => ({ ...prev, [field]: val }));
  };

  const assignMyDepartment = () => {
    const dept = currentUser?.department;
    if (!dept) return;
    const deptIds = activeMembers.filter((m) => m && m.department === dept).map((m) => m.id);
    const current = Array.isArray(eventForm.assignedMembers) ? eventForm.assignedMembers : [];
    handleEventFormChange('assignedMembers', Array.from(new Set([...current, ...deptIds])));
  };

  const handlePickProject = (projectId) => {
    if (!projectId) { handleEventFormChange('linkedProjectId', ''); handleEventFormChange('linkedProjectTitle', ''); return; }
    const p = (Array.isArray(projects) ? projects : []).find((pr) => pr.id === projectId);
    if (!p) return;
    setEventForm((prev) => ({
      ...prev,
      title: prev.title || p.title || '',
      description: prev.description || p.description || '',
      assignedMembers: Array.from(new Set([...(Array.isArray(prev.assignedMembers) ? prev.assignedMembers : []), ...((p.assignedMembers) || [])])),
      linkedProjectId: p.id,
      linkedProjectTitle: p.title || '',
    }));
  };

  // ?new=1&project=<id> (a project's "Add event") opens the new-event form
  // already linked to that project. Waits until the project has loaded.
  const newParam = searchParams.get('new');
  const projectParam = searchParams.get('project');
  useEffect(() => {
    if (!newParam || !currentUser) return;
    if (projectParam && !(projects || []).some((p) => p && p.id === projectParam)) return;
    openAddEvent();
    if (projectParam) handlePickProject(projectParam);
    setSearchParams({}, { replace: true });
    // openAddEvent / handlePickProject only set form state; run once per link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newParam, projectParam, projects, currentUser]);

  // Build the final event object from the form + routing rules.
  const buildEvent = () => {
    const base = {
      ...eventForm,
      id: editingEvent ? editingEvent.id : generateId('event'),
      category: eventForm.category || 'General',
      assignedMembers: Array.isArray(eventForm.assignedMembers) ? eventForm.assignedMembers : [],
      city: eventForm.city || '',
      branch: eventForm.branch || '',
      createdAt: eventForm.createdAt || new Date().toISOString().split('T')[0],
    };
    if (editingEvent) {
      return { ...base, status: eventForm.status || editingEvent.status || 'upcoming', organizer: editingEvent.organizer || currentUser?.id || 'admin' };
    }
    if (!currentUser?.isAdmin && needsApproval(settings, 'events')) {
      // A member's new event is a proposal routed to their manager (reportsTo).
      return { ...base, status: 'proposed', organizer: currentUser?.id, proposedBy: currentUser?.id, proposedTo: currentUser?.reportsTo || null };
    }
    if (!currentUser?.isAdmin) {
      // Event approval switched off (Settings → Approvals): live at once, as
      // their own, routed to nobody.
      const { proposedTo: _pt, ...rest } = base;
      return { ...rest, status: 'upcoming', organizer: currentUser?.id, proposedBy: currentUser?.id };
    }
    return { ...base, status: eventForm.status || 'upcoming', organizer: currentUser?.id || 'admin', proposedBy: currentUser?.id || null };
  };

  const handleSaveEvent = () => {
    if (!(eventForm.title || '').trim()) return;
    const event = buildEvent();

    // Conflict check (same date + overlapping time)
    if (event.date && event.time && event.endTime) {
      const overlaps = (Array.isArray(events) ? events : []).filter((e) => {
        if (!e) return false;
        if (editingEvent && e.id === editingEvent.id) return false;
        if ((e.status || '').toLowerCase() === 'archived') return false;
        if (e.date !== event.date) return false;
        if (e.time && e.endTime) return (event.time < e.endTime) && (event.endTime > e.time);
        return false;
      });
      if (overlaps.length > 0) {
        setPendingEvent(event);
        setConflictingEvents(overlaps);
        setConflictModalOpen(true);
        return;
      }
    }

    // base = the copy the form opened with (see SaveOptions in DataContext).
    saveEventCtx(event, editingEvent ? { base: editingEvent } : undefined);
    closeEventModal();
  };

  const forceSaveEvent = () => {
    if (pendingEvent) saveEventCtx(pendingEvent, editingEvent ? { base: editingEvent } : undefined);
    setConflictModalOpen(false);
    setConflictingEvents([]);
    setPendingEvent(null);
    closeEventModal();
  };

  const handleDeleteEvent = () => {
    if (!deleteEventConfirm) return;
    delEventCtx(deleteEventConfirm);
    setDeleteEventConfirm(null);
  };

  // Proposal / lifecycle helpers
  const canManageEvent = (e) => currentUser?.isAdmin || e.organizer === currentUser?.id || e.proposedBy === currentUser?.id;

  // RSVP: the auth uid is what the rules check (isSelfRsvp).
  const myUid = currentUser?.uid || currentUser?.id;
  const todayStr = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local
  const canRsvp = (e) => !!myUid
    && !['proposed', 'denied', 'cancelled', 'archived', 'completed'].includes((e.status || 'upcoming').toLowerCase())
    && (!e.date || e.date >= todayStr);
  const handleToggleGoing = (e, going) => { setGoing(e, going); };
  const canApproveEvent = (e) => canApproveProposal(e, currentUser);
  const handleApproveEvent = (e) => saveEventCtx({ ...e, status: 'upcoming' });
  const handleDenyEvent = (e) => saveEventCtx({ ...e, status: 'denied' });
  const handleFinishEvent = (e) => saveEventCtx({ ...e, status: 'archived' });
  const handleRestoreEvent = (e) => saveEventCtx({ ...e, status: 'upcoming' });

  const isMine = (e) => e.organizer === currentUser?.id || e.proposedBy === currentUser?.id ||
    (Array.isArray(e.assignedMembers) && e.assignedMembers.includes(currentUser?.id));

  // Who can see an event at all.
  const canSee = (e) => {
    const s = (e.status || 'upcoming').toLowerCase();
    if (currentUser?.isAdmin) return true;
    if (s === 'proposed' || s === 'denied') {
      return e.proposedBy === currentUser?.id || e.proposedTo === currentUser?.id ||
        e.organizer === currentUser?.id ||
        (Array.isArray(e.assignedMembers) && e.assignedMembers.includes(currentUser?.id));
    }
    return true; // upcoming / archived visible to all approved members
  };

  // EVENT TYPE CRUD HANDLERS
  const handleSaveEventType = () => {
    if (!eventTypeNameForm.trim()) return;
    const newName = eventTypeNameForm.trim();
    if (editingEventType && editingEventType.name !== newName) {
      const affectedEvents = events
        .filter((e) => e.category === editingEventType.name)
        .map((e) => ({ ...e, category: newName }));
      if (affectedEvents.length > 0) batchUpdateEvents(affectedEvents);
    }
    const et = { id: editingEventType ? editingEventType.id : generateId('et'), name: newName };
    saveEventType(et);
    setEditingEventType(null);
    setEventTypeNameForm('');
  };

  const handleEditEventType = (et) => { setEditingEventType(et); setEventTypeNameForm(et.name); };

  const handleDeleteEventType = (etId) => {
    const typeToDelete = eventTypes.find((et) => et.id === etId);
    if (typeToDelete) {
      const affectedEvents = events
        .filter((e) => e.category === typeToDelete.name)
        .map((e) => ({ ...e, category: 'General' }));
      if (affectedEvents.length > 0) batchUpdateEvents(affectedEvents);
    }
    deleteEventType(etId);
  };

  const handleDateClick = (date) => {
    setSelectedDate((prev) => (prev && prev.getTime() === date.getTime() ? null : date));
  };

  const filtered = useMemo(() => {
    const safeEvents = Array.isArray(events) ? events : [];
    return safeEvents
      .filter((e) => {
        if (!e) return false;
        if (!canSee(e)) return false;
        const s = (e.status || 'upcoming').toLowerCase();
        if (scope === 'archived') {
          if (s !== 'archived') return false;
        } else {
          if (s === 'archived') return false;
          if (scope === 'mine' && !isMine(e)) return false;
        }
        const eCat = (e.category || 'General').toLowerCase();
        if (filterCat !== 'All' && eCat !== filterCat.toLowerCase()) return false;
        if (filterBranch !== 'All' && (e.branch || '') !== filterBranch) return false;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, filterCat, filterBranch, selectedDate, scope, currentUser]);

  const cardHandlers = (event) => ({
    onClick: () => setDetailEvent(event),
    onEdit: canManageEvent(event) ? openEditEvent : undefined,
    onDelete: canManageEvent(event) ? setDeleteEventConfirm : undefined,
    onApprove: (event.status === 'proposed' && canApproveEvent(event)) ? handleApproveEvent : undefined,
    onDeny: (event.status === 'proposed' && canApproveEvent(event)) ? handleDenyEvent : undefined,
    onFinished: canManageEvent(event) ? handleFinishEvent : undefined,
    // "I'm going": anyone, on an event that's on and not in the past.
    isGoing: Array.isArray(event.going) && event.going.includes(myUid),
    onToggleGoing: canRsvp(event) ? handleToggleGoing : undefined,
    unreadChat: !!unreadChats[chatKey('events', event.id)],
  });


  // Names of the members assigned to an event (for the details modal).
  const assignedNames = (event) => (Array.isArray(event?.assignedMembers) ? event.assignedMembers : [])
    .map((id) => (members.find((m) => m && m.id === id)?.name))
    .filter(Boolean);

  const memberName = (id) => (members.find((m) => m && m.id === id)?.name) || '';

  const fmtEventDate = (d) => {
    if (!d) return '';
    const dt = new Date(d);
    return isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
  };

  return (
    <div>
      <PageHeader
        title="Events"
        subtitle="Stay up to date with Student Union Team events, socials, and calendar schedules."
        actions={currentUser && (
          <>
            {currentUser.isAdmin && (
              <button onClick={() => setEventTypeModalOpen(true)} className="btn-manage-depts">Manage Event Types</button>
            )}
            <button onClick={openAddEvent} className="btn-primary"><LuPlus /> {currentUser.isAdmin || !needsApproval(settings, 'events') ? 'Add Event' : 'Propose Event'}</button>
          </>
        )}
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)', marginBottom: 'var(--space-lg)' }}>
        <div className="team-filters" style={{ margin: 0 }}>
          {categories.map((cat) => (
            <button key={cat} className={`filter-btn ${filterCat === cat ? 'active' : ''}`} onClick={() => setFilterCat(cat)}>
              {cat}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-md)' }}>
          {/* Scope: All / My Events / Archive + Branch filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-md)', flexWrap: 'wrap' }}>
            <div className="view-toggle" style={{ margin: 0 }}>
              <button className={`view-toggle-btn ${scope === 'mine' ? 'active' : ''}`} onClick={() => setScope('mine')}>My Events</button>
              <button className={`view-toggle-btn ${scope === 'all' ? 'active' : ''}`} onClick={() => setScope('all')}>All Events</button>
              <button className={`view-toggle-btn ${scope === 'archived' ? 'active' : ''}`} onClick={() => setScope('archived')}>Archive</button>
            </div>

            <select
              className="form-select"
              value={filterBranch}
              onChange={(e) => setFilterBranch(e.target.value)}
              aria-label="Filter events by branch"
              style={{ margin: 0, maxWidth: '220px', fontSize: '0.8rem', padding: '7px 32px 7px 14px' }}
            >
              <option value="All">All Branches</option>
              {branchOptions.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>

          <div className="view-toggle" style={{ margin: 0 }}>
            <button className={`view-toggle-btn ${view === 'list' ? 'active' : ''}`} onClick={() => setView('list')}>List</button>
            <button className={`view-toggle-btn ${view === 'calendar' ? 'active' : ''}`} onClick={() => setView('calendar')}>Calendar</button>
          </div>
        </div>
      </div>

      {view === 'calendar' ? (
        <div className="events-layout">
          <Calendar events={filtered} onDateClick={handleDateClick} selectedDate={selectedDate} />
          <div className="events-list">
            {selectedDate && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', background: 'var(--bg-secondary)', padding: '10px 14px', borderRadius: '6px', border: '1px solid var(--border-subtle)', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                <span>Showing events on <strong>{selectedDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</strong></span>
                <button onClick={() => setSelectedDate(null)} style={{ color: '#ef4444', fontWeight: 600, border: 'none', background: 'none', cursor: 'pointer' }}>Clear Filter</button>
              </div>
            )}
            {filtered.map((event, i) => (
              <div key={event.id} style={{ position: 'relative' }}>
                <EventCard event={event} members={members} {...cardHandlers(event)} style={{ animationDelay: `${i * 60}ms` }} />
                {scope === 'archived' && canManageEvent(event) && (
                  <button onClick={() => handleRestoreEvent(event)} style={{ marginTop: '6px', width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontWeight: 600, fontSize: '0.78rem', cursor: 'pointer' }}>Restore Event</button>
                )}
              </div>
            ))}
            {filtered.length === 0 && (
              <div className="empty-state" style={{ padding: '2rem 0' }}>
                <h3>No events found</h3>
                <p>{selectedDate ? 'There are no events scheduled on this day.' : 'Nothing here for this view yet.'}</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="events-list">
          {filtered.map((event, i) => (
            <div key={event.id} style={{ position: 'relative' }}>
              <EventCard event={event} members={members} {...cardHandlers(event)} style={{ animationDelay: `${i * 60}ms` }} />
              {scope === 'archived' && canManageEvent(event) && (
                <button onClick={() => handleRestoreEvent(event)} style={{ marginTop: '6px', width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontWeight: 600, fontSize: '0.78rem', cursor: 'pointer' }}>Restore Event</button>
              )}
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="empty-state">
              <h3>No events found</h3>
              <p>Nothing here for this view yet.</p>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Event Modal */}
      <Modal
        isOpen={eventModalOpen}
        onClose={closeEventModal}
        title={`${editingEvent ? 'Edit' : (currentUser?.isAdmin ? 'Add' : 'Propose')} Event`}
      >
        <div className="modal-body">
          {!currentUser?.isAdmin && !editingEvent && needsApproval(settings, 'events') && (
            <div style={{ background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.3)', color: '#92400e', padding: '10px 14px', borderRadius: '8px', fontSize: '0.82rem', fontWeight: 600, marginBottom: '14px' }}>
              This event will be sent to your manager{currentUser?.reportsTo ? '' : ' / an admin'} for approval before it goes live.
            </div>
          )}

          {!editingEvent && myProjects.length > 0 && (
            <div className="form-group">
              <label>Create from one of your projects (optional)</label>
              <select className="form-select" value={eventForm.linkedProjectId || ''} onChange={(e) => handlePickProject(e.target.value)}>
                <option value="">— Start blank —</option>
                {myProjects.map((p) => <option key={p.id} value={p.id}>{p.title || 'Untitled project'}</option>)}
              </select>
            </div>
          )}

          <div className="form-group">
            <label>Title</label>
            <input className="form-input" value={eventForm.title || ''} onChange={(e) => handleEventFormChange('title', e.target.value)} placeholder="Event title" />
          </div>
          <div className="form-group">
            <label>Date</label>
            <input className="form-input" type="date" value={eventForm.date || ''} onChange={(e) => handleEventFormChange('date', e.target.value)} />
          </div>

          <MoreDetails open={!!editingEvent}>
          <div className="form-group">
            <label>Description</label>
            <textarea className="form-textarea" value={eventForm.description || ''} onChange={(e) => handleEventFormChange('description', e.target.value)} placeholder="Event description..." />
          </div>

          <div className="form-row">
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
              <label>City</label>
              <select className="form-select" value={eventForm.city || ''} onChange={(e) => handleEventFormChange('city', e.target.value)}>
                <option value="">Select city</option>
                {cityOptions.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>Branch</label>
              <select className="form-select" value={eventForm.branch || ''} onChange={(e) => handleEventFormChange('branch', e.target.value)}>
                <option value="">Select branch</option>
                {branchOptions.map((b) => <option key={b} value={b}>{b}</option>)}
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

          {currentUser?.isAdmin && (
            <div className="form-group">
              <label>Status</label>
              <select className="form-select" value={eventForm.status || 'upcoming'} onChange={(e) => handleEventFormChange('status', e.target.value)}>
                <option value="upcoming">Upcoming</option>
                <option value="proposed">Proposed (Needs Approval)</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          )}

          {/* Assigned Members (search + My Department) */}
          <div className="form-group">
            <label>Assigned Members {Array.isArray(eventForm.assignedMembers) && eventForm.assignedMembers.length > 0 && (
              <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>({eventForm.assignedMembers.length} selected)</span>
            )}</label>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <input className="form-input" placeholder="Search members by name, role, or department..." value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} style={{ flex: 1, minWidth: '200px', margin: 0 }} />
              {currentUser?.department && (
                <button type="button" onClick={assignMyDepartment} style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid var(--accent-start)', background: 'rgba(156,27,47,0.06)', color: 'var(--accent-start)', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }} title={`Assign everyone in ${currentUser.department}`}>
                  + My Department
                </button>
              )}
              {Array.isArray(eventForm.assignedMembers) && eventForm.assignedMembers.length > 0 && (
                <button type="button" onClick={() => handleEventFormChange('assignedMembers', [])} style={{ padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--border-color)', background: 'var(--bg-primary)', color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>Clear</button>
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', padding: '10px', background: 'var(--bg-secondary)', borderRadius: '6px', border: '1px solid var(--border-subtle)', maxHeight: '180px', overflowY: 'auto' }}>
              {activeMembers.length === 0 && <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No team members available.</span>}
              {activeMembers.length > 0 && memberOptions.length === 0 && (
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No members match “{memberSearch}”.</span>
              )}
              {memberOptions.map((m) => {
                const assignedList = Array.isArray(eventForm.assignedMembers) ? eventForm.assignedMembers : [];
                const isSelected = assignedList.includes(m.id);
                return (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() => {
                      const newList = isSelected ? assignedList.filter((id) => id !== m.id) : [...assignedList, m.id];
                      handleEventFormChange('assignedMembers', newList);
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', borderRadius: '20px', fontSize: '0.8rem', cursor: 'pointer', border: isSelected ? '1px solid var(--accent-start)' : '1px solid var(--border-color)', background: isSelected ? 'var(--accent-start)' : 'var(--bg-primary)', color: isSelected ? '#ffffff' : 'var(--text-primary)', transition: 'all 0.15s ease' }}
                  >
                    <span>{m.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          </MoreDetails>

          <div className="form-actions">
            <button className="btn-secondary" onClick={closeEventModal}>Cancel</button>
            <button className="btn-primary" onClick={handleSaveEvent} disabled={!(eventForm.title || '').trim()}>
              {editingEvent ? 'Save Changes' : (currentUser?.isAdmin || !needsApproval(settings, 'events') ? 'Add Event' : 'Submit Proposal')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Event Confirmation Modal */}
      <Modal isOpen={!!deleteEventConfirm} onClose={() => setDeleteEventConfirm(null)} title="Confirm Delete">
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
            <input className="form-input" value={eventTypeNameForm} onChange={(e) => setEventTypeNameForm(e.target.value)} placeholder={editingEventType ? 'Update name' : 'New event type name'} style={{ margin: 0 }} />
            <button onClick={handleSaveEventType} style={{ background: 'var(--accent-start)', color: '#ffffff', padding: '0 16px', borderRadius: '6px', fontWeight: 500, fontSize: '0.85rem', border: 'none', cursor: 'pointer' }}>
              {editingEventType ? 'Update' : 'Add'}
            </button>
            {editingEventType && (
              <button onClick={() => { setEditingEventType(null); setEventTypeNameForm(''); }} style={{ background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)', padding: '0 12px', borderRadius: '6px', cursor: 'pointer' }}>Cancel</button>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '250px', overflowY: 'auto', paddingRight: '4px' }}>
            {eventTypes.map((et) => (
              <div key={et.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', border: '1px solid var(--border-subtle)', borderRadius: '6px', background: 'var(--bg-secondary)' }}>
                <span style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text-primary)' }}>{et.name}</span>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button onClick={() => handleEditEventType(et)} style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '4px', padding: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', color: 'var(--text-secondary)' }} title="Edit">
                    <LuPencil style={{ fontSize: '0.72rem' }} />
                  </button>
                  <button onClick={() => handleDeleteEventType(et.id)} style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '4px', padding: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', color: 'var(--text-secondary)' }} title="Delete">
                    <LuTrash2 style={{ fontSize: '0.72rem' }} />
                  </button>
                </div>
              </div>
            ))}
            {eventTypes.length === 0 && (
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center', padding: '12px' }}>No event types found.</p>
            )}
          </div>
        </div>
      </Modal>

      {/* Conflict Warning Modal */}
      <Modal isOpen={conflictModalOpen} onClose={() => setConflictModalOpen(false)} title="Scheduling Conflict Warning">
        <div className="modal-body" style={{ minWidth: '320px', maxWidth: '440px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', textAlign: 'center', padding: '10px 0' }}>
            <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'rgba(156, 27, 47, 0.1)', color: 'var(--accent-start)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto', fontSize: '1.5rem', fontWeight: 700 }}>⚠️</div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>Overlapping Event Detected</h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
              The selected time overlaps with one or more existing events on <strong>{eventForm.date}</strong>.
            </p>
            <div style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '12px', fontSize: '0.82rem', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {conflictingEvents.map((e) => (
                <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', marginBottom: '2px' }}>
                  <span style={{ fontWeight: 650, color: 'var(--text-primary)' }}>{e.title}</span>
                  <span style={{ color: 'var(--accent-start)', fontWeight: 600 }}>{e.time} - {e.endTime || 'N/A'}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="form-actions" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginTop: '16px' }}>
            <button className="btn-secondary" onClick={() => setConflictModalOpen(false)} style={{ flex: 1 }}>Change Time</button>
            <button className="btn-primary" onClick={forceSaveEvent} style={{ flex: 1, background: 'var(--accent-start)', color: 'white', border: 'none' }}>Submit Anyway</button>
          </div>
        </div>
      </Modal>

      {/* Event Details Modal (opened by clicking a card) */}
      <Modal isOpen={!!detailEvent} onClose={() => setDetailEvent(null)} title="Event Details">
        {detailEvent && (
          <div className="modal-body" style={{ minWidth: '300px', maxWidth: '520px' }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, margin: '0 0 8px', color: 'var(--text-primary)' }}>
              {detailEvent.title || 'Untitled Event'}
            </h3>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '3px 10px', borderRadius: '12px', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}>
                {eventStatusLabels[(detailEvent.status || 'upcoming').toLowerCase()] || 'Upcoming'}
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '3px 10px', borderRadius: '12px', background: 'var(--accent-start)', color: '#ffffff' }}>
                {detailEvent.category || 'General'}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', background: 'var(--bg-secondary)', padding: '16px', borderRadius: '8px', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
              <Detail label="Date" value={fmtEventDate(detailEvent.date)} />
              <Detail label="Time" value={[detailEvent.time, detailEvent.endTime].filter(Boolean).join(' – ')} />
              <Detail label="City" value={detailEvent.city} />
              <Detail label="Branch" value={detailEvent.branch} />
              <Detail label="Location" value={detailEvent.location} />
              <Detail label="Organizer" value={memberName(detailEvent.organizer)} />
              {(detailEvent.status || '').toLowerCase() === 'proposed' && (
                <Detail label="Proposed By" value={memberName(detailEvent.proposedBy)} />
              )}
              <Detail label="From Project" value={detailEvent.linkedProjectTitle} />
            </div>

            {detailEvent.description && (
              <div style={{ marginBottom: '16px' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '6px' }}>Description</div>
                <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>{detailEvent.description}</p>
              </div>
            )}

            {assignedNames(detailEvent).length > 0 && (
              <div style={{ marginBottom: '16px' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '6px' }}>
                  Assigned Members ({assignedNames(detailEvent).length})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {assignedNames(detailEvent).map((n, i) => (
                    <span key={i} style={{ fontSize: '0.78rem', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', padding: '3px 10px', borderRadius: '999px', fontWeight: 500 }}>{n}</span>
                  ))}
                </div>
              </div>
            )}

            {/* Finished event: thank the people who ran it. */}
            {(liveDetail?.status || '').toLowerCase() === 'archived' && (() => {
              const people = [...new Set([liveDetail.organizer, ...(Array.isArray(liveDetail.assignedMembers) ? liveDetail.assignedMembers : [])])]
                .map((pid) => members.find((m) => m && m.id === pid)).filter((m) => m && m.id !== currentUser?.id);
              return people.length > 0 && (
                <div style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>🙏 Thank the organisers:</span>
                  {people.map((m) => (
                    <ThankButton key={m.id} member={m} kind="events" itemId={liveDetail.id} itemTitle={liveDetail.title} compact label={`🙏 ${String(m.name || '').split(/\s+/)[0]}`} />
                  ))}
                </div>
              );
            })()}

            <div ref={chatRef} style={{ marginBottom: '16px', scrollMarginTop: '12px' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '6px' }}>
                Event chat
              </div>
              <ChatPanel
                kind="events"
                item={liveDetail}
                height={300}
                notMemberHint="The chat is for the organisers and everyone going."
                notMemberAction={canRsvp(liveDetail) ? { label: "✅ I'm going — join the chat", onClick: () => handleToggleGoing(liveDetail, true) } : undefined}
              />
            </div>

            <div className="form-actions" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
              <button className="btn-secondary" onClick={() => setDetailEvent(null)}>Close</button>
              {canManageEvent(detailEvent) && (
                <button
                  className="btn-primary"
                  onClick={() => { const ev = detailEvent; setDetailEvent(null); openEditEvent(ev); }}
                  style={{ background: 'var(--accent-start)', color: 'white', border: 'none' }}
                >
                  Edit Event
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

    </div>
  );
}
