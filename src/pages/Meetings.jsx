import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../context/DataContext';
import CompletionReportModal from '../components/CompletionReportModal';
import {
  LuPlus,
  LuCalendar,
  LuClock,
  LuMapPin,
  LuUsers,
  LuFileText,
  LuCircleCheck,
  LuCircleX,
  LuPencil,
  LuTrash2,
  LuFilter,
  LuUser,
} from 'react-icons/lu';

// Editable notes field with local state. Persists on blur (not on every
// keystroke) to avoid a Firestore write per character and cursor-jump races
// with the real-time snapshot listener.
function MeetingNotes({ meeting, isOrganizer, onSave }) {
  const [value, setValue] = useState(meeting.notes || '');
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setValue(meeting.notes || '');
  }, [meeting.notes, editing]);

  const commit = () => {
    setEditing(false);
    if ((meeting.notes || '') !== value) {
      onSave({ ...meeting, notes: value });
    }
  };

  return (
    <textarea
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onFocus={() => setEditing(true)}
      onBlur={commit}
      readOnly={!isOrganizer}
      placeholder={isOrganizer ? "Type post-meeting notes or action points here..." : "No post-meeting notes recorded yet."}
      rows={3}
      style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: isOrganizer ? 'var(--bg-primary)' : 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.85rem', resize: 'vertical', fontFamily: 'inherit' }}
    />
  );
}

export default function Meetings() {
  const navigate = useNavigate();
  const { meetings = [], members = [], departments = [], settings = {}, currentUser, saveMeeting, deleteMeeting } = useData();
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
  const [agenda, setAgenda] = useState('');
  const [attendees, setAttendees] = useState([]);
  const [attendeeSearch, setAttendeeSearch] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState('upcoming');

  const cityOptions = useMemo(() => {
    const fromSettings = settings?.registration?.cities || settings?.cities || [];
    return fromSettings.length ? fromSettings : ['Tashkent', 'Samarkand', 'Bukhara', 'Namangan', 'Andijan', 'Fergana', 'Nukus', 'Khiva'];
  }, [settings]);

  const branchOptions = useMemo(() => {
    const fromSettings = settings?.registration?.branches || settings?.branches || [];
    return fromSettings.length ? fromSettings : ['Main Campus', 'North Campus', 'South Campus', 'City Center Campus', 'Online / Remote'];
  }, [settings]);

  // Attendees filtered by the picker search box (name / role / department).
  const attendeeOptions = useMemo(() => {
    const list = Array.isArray(members) ? members : [];
    const q = attendeeSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((m) => m && (
      (m.name || '').toLowerCase().includes(q) ||
      (m.role || '').toLowerCase().includes(q) ||
      (m.department || '').toLowerCase().includes(q)
    ));
  }, [members, attendeeSearch]);

  const addMyDepartmentAttendees = () => {
    const dept = currentUser?.department;
    if (!dept) return;
    const deptIds = (Array.isArray(members) ? members : []).filter((m) => m && m.department === dept).map((m) => m.id);
    setAttendees((prev) => Array.from(new Set([...prev, ...deptIds])));
  };

  const addAllAttendees = () => {
    setAttendees((Array.isArray(members) ? members : []).map((m) => m.id));
  };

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
    setLocation('Student Union Hall');
    setAgenda('');
    setAttendees(currentUser?.id ? [currentUser.id] : []);
    setAttendeeSearch('');
    setNotes('');
    setStatus(currentUser?.isAdmin ? 'upcoming' : 'proposed');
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
    setAgenda(m.agenda || '');
    setAttendees(m.attendees || []);
    setAttendeeSearch('');
    setNotes(m.notes || '');
    setStatus(m.status || 'upcoming');
    setShowModal(true);
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (!title.trim()) return;

    const meetingData = {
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
      agenda: agenda.trim(),
      attendees,
      organizer: editingMeeting ? editingMeeting.organizer : (currentUser?.id || 'admin'),
      proposedBy: editingMeeting ? (editingMeeting.proposedBy || currentUser?.id) : (currentUser?.id || null),
      proposedTo: editingMeeting ? (editingMeeting.proposedTo || currentUser?.reportsTo || null) : (currentUser?.reportsTo || null),
      notes: notes.trim(),
      status,
    };

    saveMeeting(meetingData);
    setShowModal(false);
  };

  const handleDelete = (m) => {
    if (window.confirm(`Are you sure you want to delete "${m.title}"?`)) {
      deleteMeeting(m);
    }
  };

  // Completion report
  const [reportMeeting, setReportMeeting] = useState(null);

  const handleReportSubmit = (report) => {
    if (!reportMeeting) return;
    saveMeeting({ ...reportMeeting, status: 'completed', report });
    setReportMeeting(null);
  };

  const toggleAttendee = (memberId) => {
    setAttendees((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId]
    );
  };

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

  const getMemberName = (id) => {
    const found = members.find((m) => m.id === id);
    return found ? found.name : 'Unknown Member';
  };

  return (
    <div className="admin-page animate-fade-in" style={{ padding: '24px', maxWidth: '1200px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '28px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>Section Meetings</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '4px' }}>
            Schedule department syncs, record agendas, and maintain editable post-meeting notes.
          </p>
        </div>
        <button
          onClick={handleOpenNew}
          className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', borderRadius: '8px', background: 'var(--accent-start)', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer', boxShadow: '0 4px 12px rgba(156, 27, 47, 0.2)' }}
        >
          <LuPlus /> {currentUser?.isAdmin ? 'Schedule Meeting' : 'Propose Meeting'}
        </button>
      </div>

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
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '20px' }}>
          {visibleMeetings.map((m) => {
            const isOrganizer = m.organizer === currentUser?.id || m.proposedBy === currentUser?.id || currentUser?.isAdmin;
            const canApproveDeny = currentUser?.isAdmin || m.proposedTo === currentUser?.id || m.proposedTo === currentUser?.email || m.proposedTo === currentUser?.uid;
            return (
              <div key={m.id} className="glass-panel" style={{ padding: '20px', borderRadius: '12px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderTop: `4px solid ${m.status === 'completed' ? '#10b981' : m.status === 'cancelled' ? '#ef4444' : m.status === 'proposed' ? '#f59e0b' : 'var(--accent-start)'}` }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '4px 10px', borderRadius: '12px', background: 'var(--bg-secondary)', color: 'var(--text-primary)', letterSpacing: '0.5px' }}>
                      {m.section}
                    </span>
                    <span style={{ 
                      fontSize: '0.75rem', 
                      fontWeight: 700, 
                      padding: '4px 10px', 
                      borderRadius: '12px', 
                      background: m.status === 'completed' ? 'rgba(16, 185, 129, 0.15)' : m.status === 'cancelled' ? 'rgba(239, 68, 68, 0.15)' : m.status === 'proposed' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                      color: m.status === 'completed' ? '#10b981' : m.status === 'cancelled' ? '#ef4444' : m.status === 'proposed' ? '#f59e0b' : '#3b82f6',
                      textTransform: 'capitalize'
                    }}>
                      {m.status}
                    </span>
                  </div>

                  <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 12px' }}>{m.title}</h3>

                  {m.description && (
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: '0 0 12px', lineHeight: 1.5 }}>{m.description}</p>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <LuCalendar style={{ color: 'var(--accent-start)' }} />
                      <span>{m.date}</span>
                    </div>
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
                          onClick={() => navigate(`/app/profile/${m.organizer}`)}
                          style={{ color: 'var(--accent-start)', cursor: 'pointer', textDecoration: 'underline' }}
                          title="View Organizer Profile"
                        >
                          {getMemberName(m.organizer)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {m.agenda && (
                    <div style={{ marginBottom: '16px', padding: '12px', background: 'var(--bg-secondary)', borderRadius: '8px' }}>
                      <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <LuFileText /> Agenda
                      </div>
                      <p style={{ margin: '0', fontSize: '0.85rem', color: 'var(--text-primary)', whiteSpace: 'pre-line', lineHeight: 1.5 }}>
                        {m.agenda}
                      </p>
                    </div>
                  )}

                  {/* Attendees */}
                  <div style={{ marginBottom: '16px' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <LuUsers /> Attendees ({m.attendees?.length || 0})
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {(m.attendees || []).map((id) => (
                        <span key={id} style={{ fontSize: '0.75rem', padding: '4px 8px', borderRadius: '6px', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
                          {getMemberName(id)}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Editable Notes */}
                  <div style={{ marginBottom: '16px' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span>Post-Meeting Notes / Minutes</span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--accent-start)', fontWeight: 500 }}>Editable</span>
                    </div>
                    <MeetingNotes meeting={m} isOrganizer={isOrganizer} onSave={saveMeeting} />
                  </div>
                </div>

                {/* Actions */}
                {m.status === 'proposed' && canApproveDeny && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)', marginBottom: '8px', background: 'rgba(245, 158, 11, 0.08)', padding: '12px', borderRadius: '8px' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#d97706', marginRight: 'auto', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      ⏳ Needs Approval
                    </span>
                    <button
                      onClick={() => saveMeeting({ ...m, status: 'upcoming' })}
                      style={{ padding: '6px 14px', borderRadius: '6px', background: '#10b981', color: '#fff', border: 'none', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <LuCircleCheck /> Approve
                    </button>
                    <button
                      onClick={() => saveMeeting({ ...m, status: 'cancelled' })}
                      style={{ padding: '6px 14px', borderRadius: '6px', background: '#ef4444', color: '#fff', border: 'none', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <LuCircleX /> Deny
                    </button>
                  </div>
                )}
                {isOrganizer && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)', flexWrap: 'wrap' }}>
                    {m.status !== 'completed' && m.status !== 'proposed' && (
                      <button
                        onClick={() => setReportMeeting(m)}
                        title="Mark Completed & file report"
                        style={{ padding: '6px 12px', borderRadius: '6px', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: 'none', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                      >
                        <LuCircleCheck /> Complete
                      </button>
                    )}
                    {m.status === 'completed' && (
                      <button
                        onClick={() => setReportMeeting(m)}
                        title={m.report ? 'View / edit report' : 'File completion report'}
                        style={{ padding: '6px 12px', borderRadius: '6px', background: m.report ? 'rgba(156,27,47,0.08)' : 'var(--bg-secondary)', color: m.report ? 'var(--accent-start)' : 'var(--text-primary)', border: '1px solid var(--border-subtle)', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                      >
                        <LuFileText /> {m.report ? `Report (${m.report.satisfaction || 0}/10)` : 'Add Report'}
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
                      style={{ padding: '6px 10px', borderRadius: '6px', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                    >
                      <LuTrash2 />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal for Create/Edit */}
      {showModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '600px', maxHeight: '90vh', overflowY: 'auto', padding: '28px', borderRadius: '16px', background: 'var(--bg-primary)' }}>
            <h2 style={{ margin: '0 0 20px', fontSize: '1.4rem', color: 'var(--text-primary)' }}>
              {editingMeeting ? 'Edit Meeting' : currentUser?.isAdmin ? 'Schedule New Meeting' : 'Propose New Meeting'}
            </h2>

            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Meeting Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Budget Review & Event Planning"
                  className="form-input"
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What is this meeting about?"
                  rows={2}
                  className="form-input"
                  style={{ width: '100%', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Section / Dept *</label>
                  <select
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                    className="form-input"
                    style={{ width: '100%' }}
                  >
                    <option value="General">General</option>
                    <option value="All Departments">All Departments</option>
                    {departments.map((dep) => {
                      const depName = typeof dep === 'object' ? (dep.name || dep.title || String(dep.id)) : dep;
                      if (depName === 'General' || depName === 'All Departments') return null;
                      return <option key={depName} value={depName}>{depName}</option>;
                    })}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    disabled={!currentUser?.isAdmin && !editingMeeting}
                    className="form-input"
                    style={{ width: '100%', opacity: (!currentUser?.isAdmin && !editingMeeting) ? 0.7 : 1 }}
                  >
                    <option value="proposed">Proposed (Needs Approval)</option>
                    <option value="upcoming">Upcoming</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Date *</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="form-input"
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Start Time</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="form-input"
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>End Time</label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="form-input"
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>City</label>
                  <select value={city} onChange={(e) => setCity(e.target.value)} className="form-input" style={{ width: '100%' }}>
                    <option value="">Select city</option>
                    {cityOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Branch</label>
                  <select value={branch} onChange={(e) => setBranch(e.target.value)} className="form-input" style={{ width: '100%' }}>
                    <option value="">Select branch</option>
                    {branchOptions.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Room / Zoom Link (optional)</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. SU Hall A or https://zoom.us/..."
                  className="form-input"
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Agenda</label>
                <textarea
                  value={agenda}
                  onChange={(e) => setAgenda(e.target.value)}
                  placeholder="List discussion points or goals for the meeting..."
                  rows={3}
                  className="form-input"
                  style={{ width: '100%', resize: 'vertical' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Attendees ({attendees.length} selected)</label>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    type="text"
                    value={attendeeSearch}
                    onChange={(e) => setAttendeeSearch(e.target.value)}
                    placeholder="Search attendees by name, role, or department..."
                    className="form-input"
                    style={{ flex: 1, minWidth: '200px', margin: 0 }}
                  />
                  {currentUser?.department && (
                    <button type="button" onClick={addMyDepartmentAttendees} style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid var(--accent-start)', background: 'rgba(156,27,47,0.06)', color: 'var(--accent-start)', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }} title={`Add everyone in ${currentUser.department}`}>
                      + My Department
                    </button>
                  )}
                  {currentUser?.isAdmin && (
                    <button type="button" onClick={addAllAttendees} style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid var(--accent-start)', background: 'rgba(156,27,47,0.06)', color: 'var(--accent-start)', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }} title="Add every member">
                      + All Members
                    </button>
                  )}
                  {attendees.length > 0 && (
                    <button type="button" onClick={() => setAttendees([])} style={{ padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
                      Clear
                    </button>
                  )}
                </div>
                <div style={{ maxHeight: '160px', overflowY: 'auto', padding: '10px', border: '1px solid var(--border-subtle)', borderRadius: '8px', background: 'var(--bg-secondary)', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {attendeeOptions.length === 0 && (
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No members match “{attendeeSearch}”.</span>
                  )}
                  {attendeeOptions.map((m) => {
                    const isSelected = attendees.includes(m.id);
                    return (
                      <button
                        type="button"
                        key={m.id}
                        onClick={() => toggleAttendee(m.id)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: '6px',
                          fontSize: '0.8rem',
                          border: isSelected ? '1px solid var(--accent-start)' : '1px solid var(--border-subtle)',
                          background: isSelected ? 'var(--accent-start)' : 'var(--bg-primary)',
                          color: isSelected ? '#fff' : 'var(--text-primary)',
                          cursor: 'pointer',
                          fontWeight: isSelected ? 600 : 400,
                          transition: 'all 0.2s ease',
                        }}
                      >
                        {m.name} {isSelected && '✓'}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Notes / Minutes (Editable Anytime)</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Record post-meeting decisions or action items here..."
                  rows={3}
                  className="form-input"
                  style={{ width: '100%', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  style={{ padding: '10px 18px', borderRadius: '8px', background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)', cursor: 'pointer', fontWeight: 600 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  style={{ padding: '10px 22px', borderRadius: '8px', background: 'var(--accent-start)', color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 600 }}
                >
                  {editingMeeting ? 'Save Changes' : currentUser?.isAdmin ? 'Schedule Meeting' : 'Submit Proposal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <CompletionReportModal
        open={!!reportMeeting}
        type="meeting"
        initial={reportMeeting?.report || null}
        onClose={() => setReportMeeting(null)}
        onSubmit={handleReportSubmit}
      />
    </div>
  );
}
