import { givenName } from '../utils/names';
import { useState, useMemo, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LuPlus, LuTriangleAlert } from 'react-icons/lu';
import EventCard from '../components/EventCard';
import AddToCalendar from '../components/AddToCalendar';
import Modal from '../components/Modal';
import { useSession, usePeople, useWork, useChatState, useActions, useHistory } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { generateId, settingsOptions, groupMeetingsByDay } from '../utils/helpers';
import { canApproveProposal, needsApproval } from '../utils/permissions';
import MoreDetails from '../components/MoreDetails';
import { FormSection, Field, FieldRow, MemberPicker, Badge, PersonChip, Toolbar, Segmented, FilterSelect, SearchBox, PastLink, BackToList, LoadingPast } from '../components/ui';
import PageHeader from '../components/PageHeader';
import ChatPanel from '../components/ChatPanel';
import ThankButton from '../components/ThankButton';
import { chatKey } from '../utils/chat';
import { useRememberedView } from '../hooks/useRememberedView';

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
  const { currentUser } = useSession();
  const { members = [], activeMembers = [], settings = {}, eventTypes = [] } = usePeople();
  const { events, projects = [] } = useWork();
  const { unreadChats = {} } = useChatState();
  const { saveEvent: saveEventCtx, deleteEvent: delEventCtx, setGoing } = useActions();
  const { notify, undoable } = useNotify();

  // 'all' | 'mine' | 'archived'. Defaults to ALL: events are for everyone to
  // attend, and "mine" (events you organize / are assigned to) left a regular
  // member looking at an empty page with nothing to say "I'm going" to.
  // Remembered per browser; 'archived' is a detour, so it isn't.
  const [scope, setScope] = useRememberedView('events:scope', 'all', ['all', 'mine']);
  const [filterBranch, setFilterBranch] = useRememberedView('events:branch', 'All'); // 'All' | a branch name
  const [search, setSearch] = useState('');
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
  // Past events load only when asked for: the past list, or a link to an event
  // that isn't among the recent ones.
  const linkedMissing = !!(chatParam || openParam) && !(events || []).some((e) => e && String(e.id) === (chatParam || openParam));
  const historyReady = useHistory(scope === 'archived' || linkedMissing);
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

  // Conflict warning state hooks
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [conflictingEvents, setConflictingEvents] = useState([]);
  const [pendingEvent, setPendingEvent] = useState(null);

  // From Settings (plus the one this event already has), never a built-in list.
  const cityOptions = useMemo(() => settingsOptions(settings, 'cities', [eventForm.city]), [settings, eventForm.city]);
  const branchOptions = useMemo(() => settingsOptions(settings, 'branches', [eventForm.branch]), [settings, eventForm.branch]);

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

  // EVENT CRUD HANDLERS
  const closeEventModal = () => { setEventModalOpen(false); setEventForm({}); };

  const openAddEvent = () => {
    setEditingEvent(null);
    setEventForm({ assignedMembers: currentUser?.id ? [currentUser.id] : [] });
   
    setEventModalOpen(true);
  };

  const openEditEvent = (ev) => {
    setEditingEvent(ev);
    setEventForm({ ...ev, assignedMembers: Array.isArray(ev.assignedMembers) ? ev.assignedMembers : [] });
   
    setEventModalOpen(true);
  };

  const handleEventFormChange = (field, val) => {
    setEventForm((prev) => ({ ...prev, [field]: val }));
  };


  // Picking a project in the form fills empty title/description from it (and
  // adds its team). From a project's own "Add event" (prefill off) only the link
  // and team are set: the event is part of that project, not a copy of its name.
  const handlePickProject = (projectId, { prefill = true } = {}) => {
    if (!projectId) { handleEventFormChange('linkedProjectId', ''); handleEventFormChange('linkedProjectTitle', ''); return; }
    const p = (Array.isArray(projects) ? projects : []).find((pr) => pr.id === projectId);
    if (!p) return;
    setEventForm((prev) => ({
      ...prev,
      title: prev.title || (prefill ? p.title || '' : ''),
      description: prev.description || (prefill ? p.description || '' : ''),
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
    if (projectParam) handlePickProject(projectParam, { prefill: false });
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
  const handleToggleGoing = async (e, going) => {
    try {
      await setGoing(e, going);
      undoable.done(going ? `You're going to “${e.title || 'the event'}” 🎉` : `You're no longer going to “${e.title || 'the event'}”`, () => setGoing(e, !going));
    } catch { notify('Could not update your RSVP.', 'error'); }
  };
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
        if (filterBranch !== 'All' && (e.branch || '') !== filterBranch) return false;
        const q = search.trim().toLowerCase();
        if (q && ![e.title, e.location, e.category, e.linkedProjectTitle].some((x) => String(x || '').toLowerCase().includes(q))) return false;
        return true;
      })
      .sort((a, b) => new Date(a.date) - new Date(b.date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, filterBranch, scope, search, currentUser]);
  // By day, like Meetings: coming up first, then (in past events) newest first.
  const eventGroups = useMemo(() => groupMeetingsByDay(filtered.map((e) => ({ ...e, startTime: e.time }))), [filtered]);
  const pastCount = useMemo(() => (historyReady ? (Array.isArray(events) ? events : [])
    .filter((e) => e && canSee(e) && (e.status || '').toLowerCase() === 'archived').length : null),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [events, currentUser, historyReady]);

  // The branch filter only appears when events actually span more than one
  // branch — otherwise it's a control that can't change anything.
  const eventBranches = useMemo(() => Array.from(new Set((Array.isArray(events) ? events : [])
    .filter((e) => e && e.branch && (e.status || 'upcoming').toLowerCase() !== 'archived')
    .map((e) => e.branch))).sort(), [events]);

  const cardHandlers = (event) => ({
    onClick: () => setDetailEvent(event),
    onEdit: canManageEvent(event) ? openEditEvent : undefined,
    onDelete: canManageEvent(event) ? setDeleteEventConfirm : undefined,
    onApprove: (event.status === 'proposed' && canApproveEvent(event)) ? handleApproveEvent : undefined,
    onDeny: (event.status === 'proposed' && canApproveEvent(event)) ? handleDenyEvent : undefined,
    // Dated events finish on their own the night after (finishPastEvents);
    // only an undated one needs the button.
    onFinished: canManageEvent(event) && !event.date ? handleFinishEvent : undefined,
    onRestore: scope === 'archived' && canManageEvent(event) ? handleRestoreEvent : undefined,
    // "I'm going": anyone, on an event that's on and not in the past.
    isGoing: Array.isArray(event.going) && event.going.includes(myUid),
    onToggleGoing: canRsvp(event) ? handleToggleGoing : undefined,
    unreadChat: unreadChats[chatKey('events', event.id)] || false,
  });


  // Names of the members assigned to an event (for the details modal).
  const assignedPeople = (event) => (Array.isArray(event?.assignedMembers) ? event.assignedMembers : [])
    .map((id) => members.find((m) => m && m.id === id))
    .filter(Boolean);

  const memberName = (id) => (members.find((m) => m && m.id === id)?.name) || '';
  const FROM_EVENTS = { label: 'Projects & events', path: '/app/events' };
  // A person's name that opens their profile (plain text when unknown).
  const personLink = (id) => {
    const m = members.find((x) => x && x.id === id);
    if (!m) return memberName(id);
    return <Link to={`/app/profile/${encodeURIComponent(m.id)}`} state={{ from: FROM_EVENTS }} className="ui-inline-link">{m.name}</Link>;
  };

  const fmtEventDate = (d) => {
    if (!d) return '';
    const dt = new Date(d);
    return isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
  };

  return (
    <div>
      <PageHeader
        title="Events"
        subtitle="What's on, and who's going."
        actions={currentUser && (
          <button onClick={openAddEvent} className="btn-primary"><LuPlus /> {currentUser.isAdmin || !needsApproval(settings, 'events') ? 'Add event' : 'Propose event'}</button>
        )}
      />

      <Toolbar search={<SearchBox value={search} onChange={setSearch} placeholder="Search events…" />}>
        {scope === 'archived'
          ? <BackToList onClick={() => setScope('all')}>Back to events</BackToList>
          : <Segmented label="Which events" value={scope} onChange={setScope} options={[{ value: 'all', label: 'All events' }, { value: 'mine', label: 'My events' }]} />}
        {/* Only when events actually span more than one branch. */}
        {eventBranches.length > 1 && (
          <FilterSelect label="Branch" value={filterBranch} onChange={setFilterBranch} allLabel="All branches" options={eventBranches} />
        )}
      </Toolbar>

      {scope === 'archived' && !historyReady ? <LoadingPast>Loading past events…</LoadingPast> : filtered.length === 0 ? (
        <div className="empty-state">
          <h3>{scope === 'archived' ? 'No past events' : 'No events coming up'}</h3>
          <p>{scope === 'archived' ? 'Finished events show up here.' : 'Nothing matches this view yet.'}</p>
        </div>
      ) : eventGroups.map((group) => (
        <section key={group.key} className={`ui-day-group${group.isPast ? ' is-past' : ''}`}>
          <div className="ui-day-head">
            {group.relative && <Badge tone={group.relative === 'Today' ? 'accent' : 'neutral'}>{group.relative}</Badge>}
            <h2 className="ui-section-title">{group.label}</h2>
            <span className="ui-day-count">{group.list.length} event{group.list.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="ui-card-grid">
            {group.list.map((event) => <EventCard key={event.id} event={event} members={members} {...cardHandlers(event)} />)}
          </div>
        </section>
      ))}

      {scope !== 'archived' && <PastLink onClick={() => setScope('archived')} count={pastCount}>See past events</PastLink>}

      {/* Add / Edit Event Modal */}
      <Modal
        isOpen={eventModalOpen}
        onClose={closeEventModal}
        title={editingEvent ? 'Edit event' : (currentUser?.isAdmin || !needsApproval(settings, 'events')) ? 'Add an event' : 'Propose an event'}
      >
        <div className="modal-body ui-form">
          {!currentUser?.isAdmin && !editingEvent && needsApproval(settings, 'events') && (
            <div className="ui-notice">
              This event will be sent to your manager{currentUser?.reportsTo ? '' : ' / an admin'} for approval before it goes live.
            </div>
          )}

          <FormSection title="What and when">
            {!editingEvent && myProjects.length > 0 && (
              <Field label="Start from one of your projects" optional hint="Fills in the title and people, and links the event to the project.">
                <select className="form-select" value={eventForm.linkedProjectId || ''} onChange={(e) => handlePickProject(e.target.value)}>
                  <option value="">— Start blank —</option>
                  {myProjects.map((p) => <option key={p.id} value={p.id}>{p.title || 'Untitled project'}</option>)}
                </select>
              </Field>
            )}
            <Field label="Title" required>
              <input className="form-input" value={eventForm.title || ''} onChange={(e) => handleEventFormChange('title', e.target.value)} placeholder="e.g. Autumn Gala" autoFocus={!editingEvent} />
            </Field>
            <FieldRow min={140}>
              <Field label="Date">
                <input className="form-input" type="date" value={eventForm.date || ''} onChange={(e) => handleEventFormChange('date', e.target.value)} />
              </Field>
              <Field label="Starts" optional>
                <input className="form-input" type="time" value={eventForm.time || ''} onChange={(e) => handleEventFormChange('time', e.target.value)} />
              </Field>
              <Field label="Ends" optional>
                <input className="form-input" type="time" value={eventForm.endTime || ''} onChange={(e) => handleEventFormChange('endTime', e.target.value)} />
              </Field>
            </FieldRow>
          </FormSection>

          <MoreDetails open={!!editingEvent}>
            <FormSection title="Details">
              <Field label="Description" optional>
                <textarea className="form-textarea" rows={3} value={eventForm.description || ''} onChange={(e) => handleEventFormChange('description', e.target.value)} placeholder="What's happening, who it's for, what to bring…" />
              </Field>
              <FieldRow>
                <Field label="Category" optional>
                  <select className="form-select" value={eventForm.category || ''} onChange={(e) => handleEventFormChange('category', e.target.value)}>
                    <option value="">Choose a category</option>
                    {eventTypes.map((et) => <option key={et.id} value={et.name}>{et.name}</option>)}
                  </select>
                </Field>
                {currentUser?.isAdmin && (
                  <Field label="Status">
                    <select className="form-select" value={eventForm.status || 'upcoming'} onChange={(e) => handleEventFormChange('status', e.target.value)}>
                      <option value="upcoming">Upcoming</option>
                      <option value="proposed">Proposed (needs approval)</option>
                      <option value="archived">Archived</option>
                    </select>
                  </Field>
                )}
              </FieldRow>
            </FormSection>

            <FormSection title="Where">
              <FieldRow>
                <Field label="City" optional>
                  <select className="form-select" value={eventForm.city || ''} onChange={(e) => handleEventFormChange('city', e.target.value)}>
                    <option value="">Choose a city</option>
                    {cityOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </Field>
                <Field label="Branch" optional>
                  <select className="form-select" value={eventForm.branch || ''} onChange={(e) => handleEventFormChange('branch', e.target.value)}>
                    <option value="">Choose a branch</option>
                    {branchOptions.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </Field>
              </FieldRow>
            </FormSection>

            <FormSection title="People" description="The organisers. Anyone can still say “I’m going”.">
              <MemberPicker label="Organisers" members={activeMembers} value={eventForm.assignedMembers || []}
                onChange={(ids) => handleEventFormChange('assignedMembers', ids)} myDepartment={currentUser?.department} />
            </FormSection>
          </MoreDetails>

          <div className="ui-form-actions">
            <button className="btn-secondary" onClick={closeEventModal}>Cancel</button>
            <button className="btn-primary" onClick={handleSaveEvent} disabled={!(eventForm.title || '').trim()}>
              {editingEvent ? 'Save changes' : (currentUser?.isAdmin || !needsApproval(settings, 'events') ? 'Add event' : 'Submit proposal')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Event Confirmation Modal */}
      <Modal isOpen={!!deleteEventConfirm} onClose={() => setDeleteEventConfirm(null)} title="Delete?">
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

      {/* Conflict Warning Modal */}
      <Modal isOpen={conflictModalOpen} onClose={() => setConflictModalOpen(false)} title="Scheduling conflict">
        <div className="modal-body" style={{ minWidth: '320px', maxWidth: '440px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', textAlign: 'center', padding: '10px 0' }}>
            <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'var(--accent-soft)', color: 'var(--accent-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto', fontSize: '1.5rem', fontWeight: 700 }}><LuTriangleAlert aria-hidden="true" /></div>
            <h3 className="ui-detail-title" style={{ margin: 0 }}>Overlapping event</h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
              The selected time overlaps with one or more existing events on <strong>{eventForm.date}</strong>.
            </p>
            <div style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '12px', fontSize: '0.82rem', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {conflictingEvents.map((e) => (
                <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', marginBottom: '2px' }}>
                  <span style={{ fontWeight: 650, color: 'var(--text-primary)' }}>{e.title}</span>
                  <span style={{ color: 'var(--accent-text)', fontWeight: 600 }}>{e.time} - {e.endTime || 'N/A'}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="form-actions" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginTop: '16px' }}>
            <button className="btn-secondary" onClick={() => setConflictModalOpen(false)} style={{ flex: 1 }}>Change time</button>
            <button className="btn-primary" onClick={forceSaveEvent} style={{ flex: 1, background: 'var(--accent-start)', color: 'white', border: 'none' }}>Submit anyway</button>
          </div>
        </div>
      </Modal>

      {/* Event details Modal (opened by clicking a card) */}
      <Modal isOpen={!!detailEvent} onClose={() => setDetailEvent(null)} title="Event details">
        {detailEvent && (
          <div className="modal-body" style={{ minWidth: '300px', maxWidth: '520px' }}>
            <h3 className="ui-detail-title">
              {detailEvent.title || 'Untitled event'}
            </h3>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
              <Badge status={(detailEvent.status || 'upcoming').toLowerCase()}>{eventStatusLabels[(detailEvent.status || 'upcoming').toLowerCase()] || 'Upcoming'}</Badge>
              <Badge tone="accent">{detailEvent.category || 'General'}</Badge>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', background: 'var(--bg-secondary)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
              <Detail label="Date" value={fmtEventDate(detailEvent.date)} />
              <Detail label="Time" value={[detailEvent.time, detailEvent.endTime].filter(Boolean).join(' – ')} />
              <Detail label="City" value={detailEvent.city} />
              <Detail label="Branch" value={detailEvent.branch} />
              <Detail label="Location" value={detailEvent.location} />
              <Detail label="Organiser" value={memberName(detailEvent.organizer) && personLink(detailEvent.organizer)} />
              {(detailEvent.status || '').toLowerCase() === 'proposed' && (
                <Detail label="Proposed by" value={memberName(detailEvent.proposedBy) && personLink(detailEvent.proposedBy)} />
              )}
              <Detail label="From project" value={detailEvent.linkedProjectTitle && (detailEvent.linkedProjectId
                ? <Link to={`/app/projects/${encodeURIComponent(detailEvent.linkedProjectId)}`} className="ui-inline-link">{detailEvent.linkedProjectTitle}</Link>
                : detailEvent.linkedProjectTitle)} />
            </div>

            {['upcoming'].includes(String(detailEvent.status || 'upcoming').toLowerCase()) && <AddToCalendar kind="events" item={detailEvent} />}

            {detailEvent.description && (
              <div style={{ marginBottom: '16px' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '6px' }}>Description</div>
                <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>{detailEvent.description}</p>
              </div>
            )}

            {assignedPeople(detailEvent).length > 0 && (
              <div style={{ marginBottom: '16px' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '6px' }}>
                  Assigned members ({assignedPeople(detailEvent).length})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {assignedPeople(detailEvent).map((m) => <PersonChip key={m.id} member={m} from={FROM_EVENTS} />)}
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
                    <ThankButton key={m.id} member={m} kind="events" itemId={liveDetail.id} itemTitle={liveDetail.title} compact label={`🙏 ${givenName(m.name)}`} />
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
                notMemberAction={canRsvp(liveDetail) ? { label: "I'm going — join the chat", onClick: () => handleToggleGoing(liveDetail, true) } : undefined}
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
