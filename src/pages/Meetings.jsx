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
  const { confirm, notify } = useNotify();
  const [filterSection, setFilterSection] = useRememberedView('meetings:section', 'ALL');
  const [filterStatus, setFilterStatus] = useRememberedView('meetings:status', 'ALL');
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
                  <Badge tone={group.relative === 'Today' ? 'accent' : 'neutral'}>{group.relative}</Badge>
                )}
                <h2 className="ui-section-title" style={{ margin: 0, color: group.isPast ? 'var(--text-secondary)' : undefined }}>{group.label}</h2>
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
                    <span style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {m.section && <Badge>{m.section}</Badge>}
                      {m.seriesId && <Badge tone="info" title={REPEAT_LABEL[m.repeat] || 'Repeats'}><LuRepeat aria-hidden="true" /> {REPEAT_LABEL[m.repeat] || 'Repeats'}</Badge>}
                    </span>
                    <Badge status={m.status || 'upcoming'} />
                  </div>

                  <h3 className="ui-detail-title" style={{ marginBottom: '12px' }}>{m.title}</h3>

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
            <h3 className="ui-detail-title">
              {detailMeeting.title || 'Untitled Meeting'}
            </h3>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
              <Badge status={detailMeeting.status || 'upcoming'} />
              {detailMeeting.section && <Badge tone="accent">{detailMeeting.section}</Badge>}
              {detailMeeting.seriesId && <Badge tone="info"><LuRepeat aria-hidden="true" /> {REPEAT_LABEL[detailMeeting.repeat] || 'Repeats'}</Badge>}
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

            {Array.isArray(detailMeeting.attendees) && detailMeeting.attendees.length > 0 && (() => {
              // Live copy: check-ins arrive from Telegram while the dialog is open.
              const present = new Set((meetings.find((m) => m.id === detailMeeting.id) || detailMeeting).present || []);
              return (
                <div style={{ marginBottom: '16px' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '6px' }}>
                    Attendees ({detailMeeting.attendees.length}){present.size > 0 && ` · ${present.size} checked in`}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {detailMeeting.attendees.map((id) => (
                      <span key={id} className="ui-chip" style={{ cursor: 'default' }} title={present.has(id) ? 'Checked in' : undefined}>
                        <Avatar member={members.find((x) => x && x.id === id) || { name: getMemberName(id) }} size={22} /> {getMemberName(id)}
                        {present.has(id) && <LuCircleCheck aria-label="checked in" style={{ color: 'var(--success)' }} />}
                      </span>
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
