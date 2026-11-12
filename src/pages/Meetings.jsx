import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { groupMeetingsByDay, clickable, settingsOptions } from '../utils/helpers';
import { canApproveProposal, needsApproval } from '../utils/permissions';
import { toneOf, toneStyle } from '../utils/tones';
import { Avatar, Badge, FormSection, Field, FieldRow, MemberPicker } from '../components/ui';
import Modal from '../components/Modal';
import {
  LuPlus,
  LuCalendar,
  LuClock,
  LuMapPin,
  LuUsers,
  LuCircleCheck,
  LuCircleX,
  LuPencil,
  LuTrash2,
  LuFilter,
  LuUser,
} from 'react-icons/lu';
import PageHeader from '../components/PageHeader';
import MeetingMinutes from '../components/MeetingMinutes';

// A label/value row for the meeting details modal; hidden when the value is empty.
function Detail({ label, value }) {
  if (value === undefined || value === null || value === '' || value === '—') return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>{label}</span>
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
  const { meetings = [], members = [], activeMembers = [], departments = [], settings = {}, currentUser, saveMeeting, deleteMeeting } = useData();
  // A member's new meeting needs approval unless switched off (Settings → Approvals).
  const mustPropose = !currentUser?.isAdmin && needsApproval(settings, 'meetings');
  const { confirm } = useNotify();
  const [filterSection, setFilterSection] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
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
  const [status, setStatus] = useState('upcoming');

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
    setShowModal(true);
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
  useEffect(() => {
    if (!openParam) return;
    const m = (meetings || []).find((x) => x && String(x.id) === openParam);
    if (!m) return;
    setDetailMeeting(m);
    setSearchParams({}, { replace: true });
  }, [openParam, meetings, setSearchParams]);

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
    if (filterStatus !== 'ALL' && m.status !== filterStatus) return false;

    return true;
  }).sort((a, b) => new Date(b.date) - new Date(a.date));

  // Group visible meetings by day for the agenda-style, date-grouped view.
  const meetingGroups = groupMeetingsByDay(visibleMeetings);

  const getMemberName = (id) => {
    const found = members.find((m) => m.id === id);
    return found ? found.name : 'Unknown Member';
  };

  return (
    <div className="admin-page animate-fade-in">
      {/* Header */}
      <PageHeader
        title="Meetings"
        subtitle="Schedule department syncs, set rooms, and manage attendees."
        actions={<button onClick={handleOpenNew} className="btn-primary"><LuPlus /> {mustPropose ? 'Propose Meeting' : 'Schedule Meeting'}</button>}
      />

      {/* Filter Bar */}
      <div className="glass-panel" style={{ padding: '16px 20px', borderRadius: '12px', marginBottom: '24px', display: 'flex', gap: '16px', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {['ALL', 'upcoming', 'proposed', 'completed', 'cancelled'].map((tab) => (
            <button
              key={tab}
              onClick={() => setFilterStatus(tab)}
              className={`filter-btn ${filterStatus === tab ? 'active' : ''}`}
              style={{
                padding: '6px 14px',
                borderRadius: '8px',
                border: filterStatus === tab ? 'none' : '1px solid var(--border-subtle)',
                background: filterStatus === tab ? 'var(--accent-start)' : 'var(--bg-secondary)',
                color: filterStatus === tab ? '#fff' : 'var(--text-primary)',
                fontWeight: 600,
                fontSize: '0.85rem',
                cursor: 'pointer',
                textTransform: 'capitalize'
              }}
            >
              {tab === 'ALL' ? 'All Meetings' : tab === 'completed' ? 'Completed / Past' : tab === 'proposed' ? 'Proposed' : tab}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <LuFilter style={{ color: 'var(--text-secondary)', fontSize: '1rem' }} />
          <select
            value={filterSection}
            onChange={(e) => setFilterSection(e.target.value)}
            style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.85rem', fontWeight: 600 }}
          >
            <option value="ALL">All Departments</option>
            <option value="General">General</option>
            {departments.map((dep) => {
              const depName = typeof dep === 'object' ? (dep.name || dep.title || String(dep.id)) : dep;
              return <option key={depName} value={depName}>{depName}</option>;
            })}
          </select>
        </div>
      </div>

      {/* Meetings List */}
      {visibleMeetings.length === 0 ? (
        <div className="glass-panel" style={{ padding: '48px', textAlign: 'center', borderRadius: '12px', color: 'var(--text-secondary)' }}>
          <LuCalendar style={{ fontSize: '3rem', opacity: 0.4, marginBottom: '12px' }} />
          <h3 style={{ margin: '0 0 8px', color: 'var(--text-primary)' }}>No Meetings Found</h3>
          <p style={{ margin: 0, fontSize: '0.9rem' }}>No meetings match your selected filters or department access.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
          {meetingGroups.map((group) => (
            <div key={group.key}>
              {/* Day header */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px', paddingBottom: '10px', borderBottom: '1px solid var(--border-subtle)' }}>
                {group.relative && (
                  <span style={{ fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.5px', textTransform: 'uppercase', padding: '4px 10px', borderRadius: '999px', background: group.relative === 'Today' ? 'var(--accent-start)' : 'var(--bg-secondary)', color: group.relative === 'Today' ? '#fff' : 'var(--text-secondary)' }}>{group.relative}</span>
                )}
                <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: group.isPast ? 'var(--text-secondary)' : 'var(--text-primary)' }}>{group.label}</h2>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>{group.list.length} meeting{group.list.length !== 1 ? 's' : ''}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 360px), 1fr))', gap: '20px' }}>
                {group.list.map((m) => {
            const isOrganizer = m.organizer === currentUser?.id || m.proposedBy === currentUser?.id || currentUser?.isAdmin;
            const canApproveDeny = canApproveProposal(m, currentUser);
            return (
              <div key={m.id} className="glass-panel" style={{ padding: '20px', borderRadius: '12px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderTop: `4px solid ${toneStyle(toneOf(m.status || 'upcoming')).color}`, boxShadow: '0 1px 3px rgba(0, 0, 0, 0.06)' }}>
                <div onClick={() => setDetailMeeting(m)} style={{ cursor: 'pointer' }} title="View meeting details">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                    {m.section ? <Badge>{m.section}</Badge> : <span />}
                    <Badge status={m.status || 'upcoming'} />
                  </div>

                  <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 12px' }}>{m.title}</h3>

                  {m.description && (
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: '0 0 12px', lineHeight: 1.5 }}>{m.description}</p>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <LuClock style={{ color: 'var(--accent-start)' }} />
                      <span>{m.startTime} - {m.endTime}</span>
                    </div>
                    {(m.city || m.branch || m.location) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <LuMapPin style={{ color: 'var(--accent-start)' }} />
                        <span>{[[m.city, m.branch].filter(Boolean).join(' · '), m.location].filter(Boolean).join(' — ')}</span>
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <LuUser style={{ color: 'var(--accent-start)' }} />
                      <span>
                        Organizer:{' '}
                        <strong
                          {...clickable((e) => { e?.stopPropagation?.(); navigate(`/app/profile/${m.organizer}`, { state: { from: { label: 'Meetings', path: '/app/meetings' } } }); })}
                          style={{ color: 'var(--accent-start)', cursor: 'pointer', textDecoration: 'underline' }}
                          title="View Organizer Profile"
                        >
                          {getMemberName(m.organizer)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Attendees */}
                  <div style={{ marginBottom: '16px' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <LuUsers /> Attendees ({m.attendees?.length || 0})
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {(m.attendees || []).map((id) => (
                        <span key={id} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', padding: '3px 9px 3px 3px', borderRadius: '999px', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
                          <Avatar member={members.find((x) => x && x.id === id) || { name: getMemberName(id) }} size={20} />
                          {getMemberName(id)}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Actions */}
                {m.status === 'proposed' && canApproveDeny && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)', marginBottom: '8px', background: 'var(--warning-bg)', padding: '12px', borderRadius: '8px' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--warning)', marginRight: 'auto', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      Needs approval
                    </span>
                    <button
                      onClick={() => saveMeeting({ ...m, status: 'upcoming' })}
                      style={{ padding: '6px 14px', borderRadius: '6px', background: 'var(--success-solid)', color: '#fff', border: 'none', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <LuCircleCheck /> Approve
                    </button>
                    <button
                      onClick={() => saveMeeting({ ...m, status: 'cancelled' })}
                      style={{ padding: '6px 14px', borderRadius: '6px', background: 'var(--danger-solid)', color: '#fff', border: 'none', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <LuCircleX /> Deny
                    </button>
                  </div>
                )}
                {isOrganizer && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)', flexWrap: 'wrap' }}>
                    {m.status !== 'completed' && m.status !== 'proposed' && (
                      <button
                        onClick={() => saveMeeting({ ...m, status: 'completed' })}
                        title="Mark this meeting completed"
                        style={{ padding: '6px 12px', borderRadius: '6px', background: 'var(--success-bg)', color: 'var(--success)', border: 'none', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                      >
                        <LuCircleCheck /> Complete
                      </button>
                    )}
                    <button
                      onClick={() => handleEdit(m)}
                      title="Edit Meeting"
                      style={{ padding: '6px 12px', borderRadius: '6px', background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <LuPencil /> Edit
                    </button>
                    <button
                      onClick={() => handleDelete(m)}
                      title="Delete Meeting"
                      style={{ padding: '6px 10px', borderRadius: '6px', background: 'var(--danger-bg)', color: 'var(--danger)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                    >
                      <LuTrash2 />
                    </button>
                  </div>
                )}
              </div>
            );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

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
              {(currentUser?.isAdmin || editingMeeting) && (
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

          <FormSection title="Who" description="Only the people invited see this meeting.">
            <MemberPicker label="Attendees" members={activeMembers} value={attendees} onChange={setAttendees}
              myDepartment={currentUser?.department} allowAll={!!currentUser?.isAdmin} />
          </FormSection>

          <div className="ui-form-actions">
            <button type="button" className="btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={!title.trim() || !date}>
              {editingMeeting ? 'Save changes' : !mustPropose ? 'Schedule meeting' : 'Submit proposal'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Meeting Details Modal (opened by clicking a card) */}
      <Modal isOpen={!!detailMeeting} onClose={() => setDetailMeeting(null)} title="Meeting Details">
        {detailMeeting && (
          <div className="modal-body" style={{ minWidth: '300px', maxWidth: '540px' }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, margin: '0 0 8px', color: 'var(--text-primary)' }}>
              {detailMeeting.title || 'Untitled Meeting'}
            </h3>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '3px 10px', borderRadius: '12px', textTransform: 'capitalize', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}>
                {detailMeeting.status || 'upcoming'}
              </span>
              {detailMeeting.section && (
                <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '3px 10px', borderRadius: '12px', background: 'var(--accent-start)', color: '#ffffff' }}>
                  {detailMeeting.section}
                </span>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', background: 'var(--bg-secondary)', padding: '16px', borderRadius: '8px', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
              <Detail label="Date" value={fmtMeetingDate(detailMeeting.date)} />
              <Detail label="Time" value={[detailMeeting.startTime, detailMeeting.endTime].filter(Boolean).join(' – ')} />
              <Detail label="City" value={detailMeeting.city} />
              <Detail label="Branch" value={detailMeeting.branch} />
              <Detail label="Room" value={detailMeeting.location} />
              <Detail label="Organizer" value={getMemberName(detailMeeting.organizer)} />
            </div>

            {detailMeeting.description && (
              <div style={{ marginBottom: '16px' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '6px' }}>Description</div>
                <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>{detailMeeting.description}</p>
              </div>
            )}

            {Array.isArray(detailMeeting.attendees) && detailMeeting.attendees.length > 0 && (
              <div style={{ marginBottom: '16px' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '6px' }}>
                  Attendees ({detailMeeting.attendees.length})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {detailMeeting.attendees.map((id) => (
                    <span key={id} style={{ fontSize: '0.78rem', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', padding: '3px 10px', borderRadius: '999px', fontWeight: 500 }}>{getMemberName(id)}</span>
                  ))}
                </div>
              </div>
            )}

            {/* Minutes: notes + action items (live copy, so saves reflect at once). */}
            {(detailMeeting.status || '') !== 'proposed' && (
              <MeetingMinutes meeting={meetings.find((m) => m.id === detailMeeting.id) || detailMeeting} />
            )}

            <div className="form-actions" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
              <button className="btn-secondary" onClick={() => setDetailMeeting(null)}>Close</button>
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
