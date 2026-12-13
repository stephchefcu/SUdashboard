import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSession, usePeople, useWork, useActions, useHistory } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { groupMeetingsByDay, clickable, settingsOptions } from '../utils/helpers';
import { canApproveProposal, needsApproval } from '../utils/permissions';
import MoreDetails from '../components/MoreDetails';
import { PersonChip, Badge, FormSection, Field, FieldRow, MemberPicker, Toolbar, Segmented, FilterSelect, SearchBox, PastLink, BackToList, LoadingPast } from '../components/ui';
import ItemCard from '../components/ItemCard';
import AddToCalendar from '../components/AddToCalendar';
import AvailabilityPicker from '../components/AvailabilityPicker';
import Modal from '../components/Modal';
import {
  LuPlus,
  LuClock,
  LuMapPin,
  LuCircleCheck,
  LuUser,
  LuRepeat,
} from 'react-icons/lu';
import PageHeader from '../components/PageHeader';
import MeetingMinutes from '../components/MeetingMinutes';
import { REPEATS, REPEAT_LABEL, MAX_REPEATS, repeatDates } from '../utils/recurrence';
import { useRememberedView } from '../hooks/useRememberedView';

// A label/value row for the meeting details modal; hidden when the value is empty.
function Detail({ label, value }) {
  if (value === undefined || value === null || value === '' || value === '—') return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      <span className="ui-field-label">{label}</span>
      <span style={{ fontSize: '0.85rem', color: 'var(--text-primary)', fontWeight: 500, wordBreak: 'break-word' }}>{value}</span>
    </div>
  );
}

const fmtMeetingDate = (d) => {
  if (!d) return '';
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
};

export default function Meetings() {
  const navigate = useNavigate();
  const { currentUser } = useSession();
  const { members = [], activeMembers = [], departments = [], settings = {} } = usePeople();
  const { meetings = [] } = useWork();
  const { saveMeeting, deleteMeeting } = useActions();
  // A member's new meeting needs approval unless switched off (Settings → Approvals).
  const mustPropose = !currentUser?.isAdmin && needsApproval(settings, 'meetings');
  const { confirm, notify } = useNotify();
  const [filterSection, setFilterSection] = useRememberedView('meetings:section', 'ALL');
  // Same toolbar as every list: All | Mine, department, search. Finished,
  // cancelled and past meetings sit behind "See past meetings" (not remembered).
  const [scope, setScope] = useRememberedView('meetings:scope', 'all', ['all', 'mine']);
  const [showPast, setShowPast] = useState(false);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState(null);

  // Form State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [section, setSection] = useState('General');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [city, setCity] = useState('');
  const [branch, setBranch] = useState('');
  const [location, setLocation] = useState('');
  const [attendees, setAttendees] = useState([]);
  const [findingTime, setFindingTime] = useState(false);
  const [status, setStatus] = useState('upcoming');
  const [repeat, setRepeat] = useState('none');
  const [repeatCount, setRepeatCount] = useState(6);

  // From Settings (plus the one this meeting already has), never a built-in list.
  const cityOptions = useMemo(() => settingsOptions(settings, 'cities', [city]), [settings, city]);
  const branchOptions = useMemo(() => settingsOptions(settings, 'branches', [branch]), [settings, branch]);




  // Open modal for new meeting
  const handleOpenNew = () => {
    setEditingMeeting(null);
    setTitle('');
    setDescription('');
    setSection(currentUser?.department || 'General');
    setDate(new Date().toISOString().split('T')[0]);
    setStartTime('10:00');
    setEndTime('11:00');
    setCity(currentUser?.city || '');
    setBranch(currentUser?.branch || '');
    setLocation('');
    setAttendees(currentUser?.id ? [currentUser.id] : []);
    setStatus(currentUser?.isAdmin || !mustPropose ? 'upcoming' : 'proposed');
    setRepeat('none');
    setRepeatCount(6);
    setFindingTime(false);
    setShowModal(true);
  };

  // Open modal for editing
  const handleEdit = (m) => {
    setEditingMeeting(m);
    setTitle(m.title || '');
    setDescription(m.description || '');
    setSection(m.section || 'General');
    setDate(m.date || new Date().toISOString().split('T')[0]);
    setStartTime(m.startTime || '10:00');
    setEndTime(m.endTime || '11:00');
    setCity(m.city || '');
    setBranch(m.branch || '');
    setLocation(m.location || '');
    setAttendees(m.attendees || []);
    setStatus(m.status || 'upcoming');
    setFindingTime(false);
    setShowModal(true);
  };

  // New, live meetings can repeat (a proposal would need each one approved).
  const canRepeat = !editingMeeting && status !== 'proposed';

  // Delete the later meetings of a series (from the details dialog).
  const laterInSeries = (m) => (m?.seriesId ? meetings.filter((x) => x && x.seriesId === m.seriesId && x.date > m.date) : []);
  const handleDeleteLater = async (m) => {
    const later = laterInSeries(m);
    if (!later.length || !(await confirm({
      title: `Delete the ${later.length} later meeting${later.length === 1 ? '' : 's'}?`,
      message: `Every “${m.title}” after ${fmtMeetingDate(m.date)} in this series is deleted. This one stays.`,
      confirmText: 'Delete them', tone: 'danger',
    }))) return;
    later.forEach((x) => deleteMeeting(x));
    notify(`Deleted ${later.length} later meeting${later.length === 1 ? '' : 's'}.`, 'success');
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (!title.trim() || !date) return; // the button is disabled too (noValidate form)

    const meetingData = {
      // Preserve server-added fields on edit (e.g. the reminder24hSentAt dedup
      // stamp and any completion report) rather than rebuilding from scratch.
      ...(editingMeeting || {}),
      id: editingMeeting ? editingMeeting.id : 'meeting-' + Date.now(),
      title: title.trim(),
      description: description.trim(),
      section,
      date,
      startTime,
      endTime,
      city: city.trim(),
      branch: branch.trim(),
      location: location.trim(),
      attendees,
      organizer: editingMeeting ? editingMeeting.organizer : (currentUser?.id || 'admin'),
      proposedBy: editingMeeting ? (editingMeeting.proposedBy || currentUser?.id) : (currentUser?.id || null),
      // Only a proposal is routed to a manager; a meeting created live (admin,
      // or approval switched off) is routed to nobody, as the rules require.
      proposedTo: editingMeeting ? (editingMeeting.proposedTo || currentUser?.reportsTo || null) : (status === 'proposed' ? (currentUser?.reportsTo || null) : null),
      status,
    };

    // Re-arm the 24h reminder when the meeting is actually rescheduled. We keep
    // the dedup stamp across ordinary edits (title/room/attendees) so those
    // don't re-send, but a changed date/start time is a new time to remind
    // about — otherwise the stale stamp suppresses the reminder forever.
    if (editingMeeting && (editingMeeting.date !== date || editingMeeting.startTime !== startTime)) {
      meetingData.reminder24hSentAt = undefined; // explicit undefined = delete the field
      // Same for the Telegram check-in: a new time gets a new prompt, and
      // check-ins for the old time no longer mean anything.
      meetingData.checkInSentAt = undefined;
      meetingData.present = undefined;
    }

    // A repeating meeting: one meeting per date, sharing a seriesId. Only the
    // first sends the Telegram notice (silent for the rest), so attendees get
    // one message, not six. Proposals don't repeat — each would need approval.
    const dates = canRepeat ? repeatDates(date, repeat, repeatCount) : [];
    if (dates.length > 1) {
      const seriesId = `series-${Date.now()}`;
      dates.forEach((d, i) => {
        saveMeeting({ ...meetingData, id: `${meetingData.id}-${i + 1}`, date: d, seriesId, repeat }, { silent: i > 0 });
      });
      notify(`${dates.length} meetings added — ${REPEAT_LABEL[repeat].toLowerCase()} until ${fmtMeetingDate(dates[dates.length - 1])}.`, 'success');
      setShowModal(false);
      return;
    }

    // base = the copy the form opened with (see SaveOptions in DataContext).
    saveMeeting(meetingData, editingMeeting ? { base: editingMeeting } : undefined);
    setShowModal(false);
  };

  const handleDelete = async (m) => {
    const ok = await confirm({
      title: 'Delete meeting?',
      message: `“${m.title}” will be permanently deleted. This can't be undone.`,
      confirmText: 'Delete',
      tone: 'danger',
    });
    if (ok) deleteMeeting(m);
  };

  // Meeting shown in the read-only details modal (opened by clicking a card).
  const [detailMeeting, setDetailMeeting] = useState(null);
  // ?open=<id> (the bot's "Open in dashboard") opens that meeting's details.
  const [searchParams, setSearchParams] = useSearchParams();
  const openParam = searchParams.get('open');
  // Older meetings load only when asked for: the past list, or a link to one.
  const linkedMissing = !!openParam && !(meetings || []).some((x) => x && String(x.id) === openParam);
  const historyReady = useHistory(showPast || linkedMissing);
  useEffect(() => {
    if (!openParam) return;
    const m = (meetings || []).find((x) => x && String(x.id) === openParam);
    if (!m) return;
    setDetailMeeting(m);
    setSearchParams({}, { replace: true });
  }, [openParam, meetings, setSearchParams]);

  // "Mine": I organise it, proposed it, or I'm invited.
  const isMyMeeting = (m) => m.organizer === currentUser?.id || m.proposedBy === currentUser?.id
    || (Array.isArray(m.attendees) && m.attendees.includes(currentUser?.id));
  // Over: completed, cancelled, or its day has passed.
  const todayStr = new Date().toLocaleDateString('en-CA');
  const isPastMeeting = (m) => ['completed', 'cancelled'].includes(m.status) || (!!m.date && m.date < todayStr);

  // Filter meetings based on user permissions and selected filters
  const visibleMeetings = meetings.filter((m) => {
    if (!m) return false;
    if (m.status === 'proposed') {
      const isProposerOrManager =
        currentUser?.isAdmin ||
        m.proposedBy === currentUser?.id ||
        m.organizer === currentUser?.id ||
        m.proposedTo === currentUser?.id ||
        m.proposedTo === currentUser?.email ||
        m.proposedTo === currentUser?.uid;
      if (!isProposerOrManager) return false;
    } else {
      // Meetings are visible only to their assigned attendees (plus the
      // organizer/proposer and admins) — not broadcast to a whole department.
      const canView =
        currentUser?.isAdmin ||
        m.organizer === currentUser?.id ||
        m.proposedBy === currentUser?.id ||
        (Array.isArray(m.attendees) && m.attendees.includes(currentUser?.id));
      if (!canView) return false;
    }

    if (filterSection !== 'ALL' && m.section !== filterSection) return false;
    if (scope === 'mine' && !isMyMeeting(m)) return false;
    const q = search.trim().toLowerCase();
    if (q && ![m.title, m.description, m.location, m.section].some((x) => String(x || '').toLowerCase().includes(q))) return false;
    return isPastMeeting(m) === showPast;
  }).sort((a, b) => new Date(b.date) - new Date(a.date));
  const pastCount = historyReady ? meetings.filter((m) => m && isPastMeeting(m) && (currentUser?.isAdmin || isMyMeeting(m))).length : null;

  // Group visible meetings by day for the agenda-style, date-grouped view.
  const meetingGroups = groupMeetingsByDay(visibleMeetings);

  const getMemberName = (id) => {
    const found = members.find((m) => m.id === id);
    return found ? found.name : 'Unknown member';
  };

  return (
    <div className="admin-page animate-fade-in">
      {/* Header */}
      <PageHeader
        title="Meetings"
        subtitle="Schedule department syncs, set rooms, and manage attendees."
        actions={<button onClick={handleOpenNew} className="btn-primary"><LuPlus /> {mustPropose ? 'Propose meeting' : 'Schedule meeting'}</button>}
      />

      <Toolbar search={<SearchBox value={search} onChange={setSearch} placeholder="Search meetings…" />}>
        {showPast
          ? <BackToList onClick={() => setShowPast(false)}>Back to meetings</BackToList>
          : <Segmented label="Which meetings" value={scope} onChange={setScope} options={[{ value: 'all', label: 'All meetings' }, { value: 'mine', label: 'My meetings' }]} />}
        <FilterSelect label="Department" value={filterSection} onChange={setFilterSection} allValue="ALL" allLabel="All departments"
          options={['General', ...departments.map((dep) => (typeof dep === 'object' ? (dep.name || dep.title || String(dep.id)) : dep))]} />
      </Toolbar>

      {/* Meetings, by day */}
      {showPast && !historyReady ? <LoadingPast>Loading past meetings…</LoadingPast> : visibleMeetings.length === 0 ? (
        <div className="empty-state">
          <h3>{showPast ? 'No past meetings' : 'No meetings coming up'}</h3>
          <p>{showPast ? 'Finished and cancelled meetings show up here.' : 'Nothing matches this view yet.'}</p>
        </div>
      ) : (
        meetingGroups.map((group) => (
          <section key={group.key} className={`ui-day-group${group.isPast ? ' is-past' : ''}`}>
            <div className="ui-day-head">
              {group.relative && <Badge tone={group.relative === 'Today' ? 'accent' : 'neutral'}>{group.relative}</Badge>}
              <h2 className="ui-section-title">{group.label}</h2>
              <span className="ui-day-count">{group.list.length} meeting{group.list.length !== 1 ? 's' : ''}</span>
            </div>
            <div className="ui-card-grid">
              {group.list.map((m) => {
                const isOrganizer = m.organizer === currentUser?.id || m.proposedBy === currentUser?.id || currentUser?.isAdmin;
                const canApproveDeny = m.status === 'proposed' && canApproveProposal(m, currentUser);
                return (
                  <ItemCard
                    key={m.id}
                    status={m.status || 'upcoming'}
                    tags={[
                      m.section && <Badge key="dept">{m.section}</Badge>,
                      m.seriesId && <Badge key="rep" tone="info" title={REPEAT_LABEL[m.repeat] || 'Repeats'}><LuRepeat aria-hidden="true" /> {REPEAT_LABEL[m.repeat] || 'Repeats'}</Badge>,
                    ]}
                    title={m.title}
                    description={m.description}
                    meta={[
                      // Same "Wed 9 Dec · 15:00 – 16:00" line as an event card.
                      { icon: LuClock, text: [m.date && new Date(m.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }), [m.startTime, m.endTime].filter(Boolean).join(' – ')].filter(Boolean).join(' · ') },
                      { icon: LuMapPin, text: [[m.city, m.branch].filter(Boolean).join(' · '), m.location].filter(Boolean).join(' — ') },
                      // Plain text like the rest of the card (the card opens the details; the profile is a tap away there).
                      { icon: LuUser, text: m.organizer && `Organiser: ${getMemberName(m.organizer)}` },
                    ]}
                    people={(m.attendees || []).map((id) => members.find((x) => x && x.id === id) || { id, name: getMemberName(id), known: false })}
                    from={{ label: 'Meetings', path: '/app/meetings' }}
                    peopleLabel="Attendees"
                    action={isOrganizer && !['completed', 'cancelled', 'proposed'].includes(m.status) && (
                      <button type="button" className="ui-pill-btn is-primary" title="Mark this meeting completed" onClick={(e) => { e.stopPropagation(); saveMeeting({ ...m, status: 'completed' }); }}>
                        <LuCircleCheck aria-hidden="true" /> Complete
                      </button>
                    )}
                    onEdit={isOrganizer ? () => handleEdit(m) : undefined}
                    onDelete={isOrganizer ? () => handleDelete(m) : undefined}
                    onApprove={canApproveDeny ? () => saveMeeting({ ...m, status: 'upcoming' }) : undefined}
                    onDeny={canApproveDeny ? () => saveMeeting({ ...m, status: 'cancelled' }) : undefined}
                    onClick={() => setDetailMeeting(m)}
                  />
                );
              })}
            </div>
          </section>
        ))
      )}

      {!showPast && <PastLink onClick={() => setShowPast(true)} count={pastCount}>See past meetings</PastLink>}

      {/* Create / edit */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        size="lg"
        title={editingMeeting ? 'Edit meeting' : mustPropose ? 'Propose a meeting' : 'Schedule a meeting'}
        subtitle={!editingMeeting && mustPropose ? `Sent to your manager${currentUser?.reportsTo ? '' : ' / an admin'} for approval first.` : undefined}
      >
        <form onSubmit={handleSave} className="ui-form" noValidate>
          <FormSection title="What and when">
            <Field label="Title" required>
              <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Budget review" className="form-input" autoFocus={!editingMeeting} />
            </Field>
            <FieldRow min={140}>
              <Field label="Date" required>
                <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="form-input" />
              </Field>
              <Field label="Starts" optional>
                <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="form-input" />
              </Field>
              <Field label="Ends" optional>
                <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="form-input" />
              </Field>
            </FieldRow>
            <button type="button" className="ui-link" style={{ alignSelf: 'flex-start' }} aria-expanded={findingTime} onClick={() => setFindingTime((v) => !v)}>
              {findingTime ? 'Hide free times' : 'Find a time when everyone’s free'}
            </button>
            {findingTime && (
              <AvailabilityPicker
                people={[...new Set([currentUser?.id, ...attendees].filter(Boolean).map(String))]}
                who="everyone" busyText={attendees.length ? 'Faded times: someone invited, or you, is busy.' : 'Faded times: you’re busy. Add people under Who to see their free time too.'}
                selected={date && startTime ? [{ date, startTime, endTime }] : []}
                onToggle={(slot) => { setDate(slot.date); setStartTime(slot.startTime); setEndTime(slot.endTime); setFindingTime(false); }}
                max={1} skipMeeting={editingMeeting?.id || null} />
            )}
          </FormSection>

          <FormSection title="Who" description="Only the people invited see this meeting.">
            <MemberPicker label="Attendees" members={activeMembers} value={attendees} onChange={setAttendees}
              myDepartment={currentUser?.department} allowAll={!!currentUser?.isAdmin} />
          </FormSection>

          <MoreDetails open={!!editingMeeting} hint="agenda, repeats and place, all optional">
            <FormSection title="Details">
              {canRepeat && (
                <FieldRow min={160}>
                  <Field label="Repeats">
                    <select value={repeat} onChange={(e) => setRepeat(e.target.value)} className="form-select">
                      {REPEATS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                    </select>
                  </Field>
                  {repeat !== 'none' && (
                    <Field label="How many times" hint={(() => { const d = repeatDates(date, repeat, repeatCount); return d.length > 1 ? `Last one: ${fmtMeetingDate(d[d.length - 1])}` : undefined; })()}>
                      <input type="number" min={2} max={MAX_REPEATS} value={repeatCount} onChange={(e) => setRepeatCount(e.target.value)} className="form-input" />
                    </Field>
                  )}
                </FieldRow>
              )}
              <Field label="Agenda" optional>
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this meeting about?" rows={2} className="form-textarea" />
              </Field>
              <FieldRow>
                <Field label="For" hint="Which part of the union this meeting is for.">
                  <select value={section} onChange={(e) => setSection(e.target.value)} className="form-select">
                    <option value="General">General</option>
                    <option value="All Departments">All departments</option>
                    {departments.map((dep) => {
                      const depName = typeof dep === 'object' ? (dep.name || dep.title || String(dep.id)) : dep;
                      if (depName === 'General' || depName === 'All Departments') return null;
                      return <option key={depName} value={depName}>{depName}</option>;
                    })}
                  </select>
                </Field>
                {editingMeeting && (
                  <Field label="Status">
                    <select value={status} onChange={(e) => setStatus(e.target.value)} disabled={!currentUser?.isAdmin && !editingMeeting} className="form-select">
                      <option value="proposed">Proposed (needs approval)</option>
                      <option value="upcoming">Upcoming</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </Field>
                )}
              </FieldRow>
            </FormSection>

            <FormSection title="Where">
              <FieldRow min={150}>
                <Field label="City" optional>
                  <select value={city} onChange={(e) => setCity(e.target.value)} className="form-select">
                    <option value="">Choose a city</option>
                    {cityOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </Field>
                <Field label="Branch" optional>
                  <select value={branch} onChange={(e) => setBranch(e.target.value)} className="form-select">
                    <option value="">Choose a branch</option>
                    {branchOptions.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </Field>
                <Field label="Room" optional>
                  <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Room 204" className="form-input" />
                </Field>
              </FieldRow>
            </FormSection>
          </MoreDetails>

          <div className="ui-form-actions">
            <button type="button" className="btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={!title.trim() || !date}>
              {editingMeeting ? 'Save changes' : !mustPropose ? 'Schedule meeting' : 'Submit proposal'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Meeting details Modal (opened by clicking a card) */}
      <Modal isOpen={!!detailMeeting} onClose={() => setDetailMeeting(null)} title="Meeting details">
        {detailMeeting && (
          <div className="modal-body" style={{ minWidth: '300px', maxWidth: '540px' }}>
            <h3 className="ui-detail-title">
              {detailMeeting.title || 'Untitled meeting'}
            </h3>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
              <Badge status={detailMeeting.status || 'upcoming'} />
              {detailMeeting.section && <Badge tone="accent">{detailMeeting.section}</Badge>}
              {detailMeeting.seriesId && <Badge tone="info"><LuRepeat aria-hidden="true" /> {REPEAT_LABEL[detailMeeting.repeat] || 'Repeats'}</Badge>}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', background: 'var(--bg-secondary)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
              <Detail label="Date" value={fmtMeetingDate(detailMeeting.date)} />
              <Detail label="Time" value={[detailMeeting.startTime, detailMeeting.endTime].filter(Boolean).join(' – ')} />
              <Detail label="City" value={detailMeeting.city} />
              <Detail label="Branch" value={detailMeeting.branch} />
              <Detail label="Room" value={detailMeeting.location} />
              <Detail label="Organiser" value={detailMeeting.organizer && (
                <span {...clickable(() => { setDetailMeeting(null); navigate(`/app/profile/${detailMeeting.organizer}`, { state: { from: { label: 'Meetings', path: '/app/meetings' } } }); })} className="ui-inline-link" title="View organiser's profile">
                  {getMemberName(detailMeeting.organizer)}
                </span>
              )} />
            </div>

            {!['completed', 'proposed'].includes(String(detailMeeting.status || '').toLowerCase()) && <AddToCalendar kind="meetings" item={detailMeeting} />}

            {detailMeeting.description && (
              <div style={{ marginBottom: '16px' }}>
                <div className="ui-field-label" style={{ marginBottom: '6px' }}>Description</div>
                <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>{detailMeeting.description}</p>
              </div>
            )}

            {Array.isArray(detailMeeting.attendees) && detailMeeting.attendees.length > 0 && (() => {
              // Live copy: check-ins arrive from Telegram while the dialog is open.
              const present = new Set((meetings.find((m) => m.id === detailMeeting.id) || detailMeeting).present || []);
              return (
                <div style={{ marginBottom: '16px' }}>
                  <div className="ui-field-label" style={{ marginBottom: '6px' }}>
                    Attendees ({detailMeeting.attendees.length}){present.size > 0 && ` · ${present.size} checked in`}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {detailMeeting.attendees.map((id) => (
                      <PersonChip key={id} member={members.find((x) => x && x.id === id)} name={getMemberName(id)} title={present.has(id) ? 'Checked in' : undefined}
                        from={{ label: 'Meetings', path: '/app/meetings' }}>
                        {present.has(id) && <LuCircleCheck aria-label="checked in" style={{ color: 'var(--success)' }} />}
                      </PersonChip>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Minutes: notes + action items (live copy, so saves reflect at once). */}
            {(detailMeeting.status || '') !== 'proposed' && (
              <MeetingMinutes meeting={meetings.find((m) => m.id === detailMeeting.id) || detailMeeting} />
            )}

            <div className="form-actions" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', flexWrap: 'wrap' }}>
              <button className="btn-secondary" onClick={() => setDetailMeeting(null)}>Close</button>
              {laterInSeries(detailMeeting).length > 0 && (currentUser?.isAdmin || detailMeeting.organizer === currentUser?.id) && (
                <button className="btn-secondary" onClick={() => handleDeleteLater(detailMeeting)}>
                  Delete later repeats ({laterInSeries(detailMeeting).length})
                </button>
              )}
              {(currentUser?.isAdmin || detailMeeting.organizer === currentUser?.id || detailMeeting.proposedBy === currentUser?.id) && (
                <button
                  className="btn-primary"
                  onClick={() => { const mt = detailMeeting; setDetailMeeting(null); handleEdit(mt); }}
                  style={{ background: 'var(--accent-start)', color: 'white', border: 'none' }}
                >
                  Edit Meeting
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

    </div>
  );
}
