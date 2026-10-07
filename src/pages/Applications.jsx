import { useState, useMemo, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { LuCheck, LuX, LuSearch, LuUserCheck, LuMapPin, LuCalendarDays, LuTriangleAlert } from 'react-icons/lu';
import Modal from '../components/Modal';
import { useData } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { generateId, getInitials, toList, buildApprovedMemberData, safeUrl } from '../utils/helpers';
import PageHeader from '../components/PageHeader';
import { findPossibleDuplicates, isNameOnly, decisionsByApplication, managerOptionGroups } from '../utils/applicationReview';

// A single label/value row in the applicant detail grid. Renders nothing when
// the value is empty so the modal only shows what the applicant actually filled.
function Detail({ label, value }) {
  if (value === undefined || value === null || value === '' || value === '—') return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>{label}</span>
      <span style={{ fontSize: '0.85rem', color: 'var(--text-primary)', fontWeight: 500, wordBreak: 'break-word' }}>{value}</span>
    </div>
  );
}

const FIELD_LABELS = { email: 'email', phone: 'phone', name: 'name' };

// Warns that an applicant looks like someone already in the system. A name-only
// match is shown softer (amber) than an email/phone match (red): common names
// collide, contact details rarely do.
function DuplicateWarning({ dupes }) {
  if (!dupes || dupes.length === 0) return null;
  const soft = isNameOnly(dupes);
  const tone = soft ? 'var(--color-medium)' : 'var(--color-urgent)';
  return (
    <div role="alert" style={{ marginBottom: '16px', padding: '12px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', borderLeft: `3px solid ${tone}`, background: 'var(--bg-secondary)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', fontWeight: 700, color: tone, marginBottom: '6px' }}>
        <LuTriangleAlert style={{ flexShrink: 0 }} />
        {soft ? 'Same name as someone already on record' : 'This may be someone already on record'}
      </div>
      <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
        {dupes.slice(0, 5).map((d) => (
          <li key={`${d.kind}-${d.id}`} style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            <strong style={{ color: 'var(--text-primary)' }}>{d.name || 'Unnamed'}</strong>
            {' — '}
            {d.kind === 'member'
              ? (d.status === 'archived' ? 'former (archived) member' : 'current member')
              : `${d.status} application`}
            {', same '}{d.on.map((f) => FIELD_LABELS[f] || f).join(' + ')}
          </li>
        ))}
      </ul>
      {dupes.length > 5 && (
        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>…and {dupes.length - 5} more</div>
      )}
    </div>
  );
}

export default function Applications() {
  const {
    applications = [],
    members = [],
    approveMember,
    rejectApplication,
    departments = [],
    currentUser,
    subscribeApplicationDecisions
  } = useData();

  const { notify, dismiss, promptText } = useNotify();
  const isAdmin = currentUser?.isAdmin === true;
  const [activeTab, setActiveTab] = useState('pending'); // 'pending' | 'approved' | 'rejected'
  const [search, setSearch] = useState('');
  const [selectedApp, setSelectedApp] = useState(null);

  // Approval Modal & Form State. `approvingApp` is kept separate from
  // `selectedApp` (the inspect modal) so approving from the table row never
  // pops the review modal open.
  const [approvalModalOpen, setApprovalModalOpen] = useState(false);
  const [approvingApp, setApprovingApp] = useState(null);
  const [approvalForm, setApprovalForm] = useState({});
  const [approving, setApproving] = useState(false);
  const [rejectingId, setRejectingId] = useState(null);
  // Bulk reject (Pending tab only) — for clearing spam/test sign-ups. Approving
  // stays one at a time: each approval sets a role and a manager.
  const [checkedIds, setCheckedIds] = useState(() => new Set());
  const [bulkRejecting, setBulkRejecting] = useState(false);

  // Who approved/rejected each application and when. The application doc only
  // stores the resulting status; the decision lives in the audit log.
  const [decisionEntries, setDecisionEntries] = useState([]);
  useEffect(() => {
    if (!isAdmin || !subscribeApplicationDecisions) return;
    const unsub = subscribeApplicationDecisions(setDecisionEntries);
    return () => unsub && unsub();
  }, [isAdmin, subscribeApplicationDecisions]);
  const decisions = useMemo(() => decisionsByApplication(decisionEntries), [decisionEntries]);

  // Possible duplicates for every pending application (cheap: a few hundred
  // records at most), so the table can flag them before anyone opens a row.
  const dupesById = useMemo(() => {
    const map = new Map();
    (Array.isArray(applications) ? applications : []).forEach((a) => {
      if (a?.status !== 'pending') return;
      const d = findPossibleDuplicates(a, members, applications);
      if (d.length) map.set(a.id, d);
    });
    return map;
  }, [applications, members]);

  const managerGroups = useMemo(() => managerOptionGroups(members), [members]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    setCheckedIds(new Set());
  };

  const closeApprovalModal = () => {
    setApprovalModalOpen(false);
    setApprovingApp(null);
  };

  const handleReject = async (app) => {
    const reason = await promptText({
      title: `Reject ${app.name || 'applicant'}?`,
      message: 'Optionally record a reason for rejection (kept on the application; the applicant is not emailed). Leave blank to skip.',
      placeholder: 'Reason for rejection…',
      multiline: true,
      confirmText: 'Reject',
      cancelText: 'Cancel',
    });
    if (reason === null) return; // cancelled
    setRejectingId(app.id);
    const toastId = notify(`Rejecting ${app.name || 'application'}…`, 'info', { duration: 0 });
    try {
      await rejectApplication(app.id, reason.trim());
      setSelectedApp(null);
      notify(`${app.name || 'Application'} was rejected.`, 'success');
    } catch (err) {
      console.error('Reject failed:', err);
      notify('Failed to reject: ' + (err.message || 'Please try again.'), 'error');
    } finally {
      dismiss(toastId);
      setRejectingId(null);
    }
  };

  const handleBulkReject = async () => {
    const targets = (Array.isArray(applications) ? applications : [])
      .filter((a) => a && a.status === 'pending' && checkedIds.has(a.id));
    if (targets.length === 0 || bulkRejecting) return;
    const reason = await promptText({
      title: `Reject ${targets.length} application${targets.length === 1 ? '' : 's'}?`,
      message: 'The same reason is recorded on each (applicants are not emailed). Leave blank to skip.',
      placeholder: 'Reason for rejection…',
      multiline: true,
      confirmText: `Reject ${targets.length}`,
      cancelText: 'Cancel',
    });
    if (reason === null) return;
    setBulkRejecting(true);
    const toastId = notify(`Rejecting ${targets.length} application(s)…`, 'info', { duration: 0 });
    const failed = [];
    try {
      // Small batches: each is a Cloud Function call; don't fire 50 at once.
      for (let i = 0; i < targets.length; i += 5) {
        const batch = targets.slice(i, i + 5);
        const results = await Promise.allSettled(batch.map((a) => rejectApplication(a.id, reason.trim())));
        results.forEach((r, j) => { if (r.status === 'rejected') failed.push(batch[j]); });
      }
    } finally {
      dismiss(toastId);
      setBulkRejecting(false);
    }
    const done = targets.length - failed.length;
    // Keep only the failures selected, so a retry is one click.
    setCheckedIds(new Set(failed.map((a) => a.id)));
    if (failed.length === 0) {
      notify(`${done} application${done === 1 ? '' : 's'} rejected.`, 'success');
    } else {
      notify(`${done} rejected; ${failed.length} failed (${failed.map((a) => a.name || a.id).join(', ')}). They're still selected — try again.`, 'error');
    }
  };

  const toggleChecked = (id) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handleApprovalChange = (field, value) => {
    setApprovalForm((prev) => ({ ...prev, [field]: value }));
  };

  const openApproveModal = (app) => {
    const emailPrefix = app.email ? app.email.split('@')[0].trim().toLowerCase() : '';
    const cleanName = app.name ? app.name.trim().toLowerCase().replace(/\s+/g, '.') : '';
    const autoUsername = emailPrefix || cleanName || `user.${generateId().substring(0, 5)}`;

    setApprovalForm({
      name: app.name || '',
      email: app.email || '',
      username: autoUsername,
      // Snap to a valid department option so a stale value (e.g. an applicant's
      // saved "Events" that no longer exists) doesn't silently approve wrong.
      department: (departments.find((d) => d.name === app.department)?.name)
        || (departments[0] ? departments[0].name : 'General'),
      // Never let an applicant's self-declared "Admin" pre-fill the role — that
      // would grant admin on a blind approve (the approveMember function derives
      // the admin claim from role === 'Admin'). Granting admin must be a
      // deliberate choice the approver types in.
      role: (app.role && String(app.role).trim().toLowerCase() !== 'admin') ? app.role : 'Officer',
      phone: app.phone || '',
      faculty: app.faculty || '',
      skills: app.skills || '',
      // Pre-fill the manager the applicant chose during registration so the
      // "Reports To" dropdown reflects their selection instead of defaulting to
      // "None". Only keep it if that manager is still an active member.
      reportsTo: managerGroups.some((g) => g.members.some((m) => m.id === app.reportsTo)) ? app.reportsTo : ''
    });
    setApprovingApp(app);
    setApprovalModalOpen(true);
  };

  const handleConfirmApproval = async (e) => {
    e.preventDefault();
    if (!approvingApp || approving) return;

    // The applicant's uid == their application id (Firebase Auth uid). The
    // approveMember Cloud Function creates the member profile and grants access
    // (sets the `approved` custom claim). Access is impossible before this.
    const memberData = buildApprovedMemberData(approvingApp, approvalForm);

    setApproving(true);
    const toastId = notify(`Approving ${memberData.name || 'member'}…`, 'info', { duration: 0 });
    try {
      await approveMember(approvingApp.id, memberData);
      closeApprovalModal();
      setSelectedApp(null);
      notify(`${memberData.name || 'Applicant'} approved and added to the team.`, 'success');
    } catch (err) {
      console.error('Approval failed:', err);
      notify('Approval failed: ' + (err.message || 'Please try again.'), 'error');
    } finally {
      dismiss(toastId);
      setApproving(false);
    }
  };

  const filtered = useMemo(() => {
    const list = Array.isArray(applications) ? applications : [];
    return list.filter((app) => {
      if (!app) return false;
      const matchesTab = app.status === activeTab;
      const matchesSearch =
        (app.name || '').toLowerCase().includes(search.toLowerCase()) ||
        (app.email || '').toLowerCase().includes(search.toLowerCase()) ||
        (app.department || '').toLowerCase().includes(search.toLowerCase());
      return matchesTab && matchesSearch;
    }).sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  }, [applications, activeTab, search]);

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const getMemberName = (id) => {
    if (!id) return '';
    const m = members.find((x) => x && x.id === id);
    return m ? m.name : '';
  };

  // "Approved by Jane Doe · 7 Oct 2026" — the actor's member name when we have
  // it, else the email the audit entry recorded.
  const decisionText = (appId) => {
    const d = decisions.get(appId);
    if (!d) return '';
    const who = getMemberName(d.actorUid) || d.actorEmail || 'an admin';
    const when = new Date(d.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    return `${d.action === 'member_approved' ? 'Approved' : 'Rejected'} by ${who} · ${when}`;
  };

  // Checkbox state for the visible pending rows (filtered by search).
  const visiblePendingIds = activeTab === 'pending' ? filtered.map((a) => a.id) : [];
  const allVisibleChecked = visiblePendingIds.length > 0 && visiblePendingIds.every((id) => checkedIds.has(id));
  const checkedCount = visiblePendingIds.filter((id) => checkedIds.has(id)).length;
  const toggleAllVisible = () => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleChecked) visiblePendingIds.forEach((id) => next.delete(id));
      else visiblePendingIds.forEach((id) => next.add(id));
      return next;
    });
  };

  if (!currentUser?.isAdmin) {
    return <Navigate to="/app" replace />;
  }

  return (
    <div style={{ animation: 'fadeIn 0.3s ease' }}>
      <PageHeader title="Applications" subtitle="New member sign-ups waiting for review. Approving gives them access to the dashboard." />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)', marginBottom: 'var(--space-lg)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-md)' }}>
          {/* Tabs */}
          <div className="view-toggle" style={{ margin: 0 }}>
            <button
              className={`view-toggle-btn ${activeTab === 'pending' ? 'active' : ''}`}
              onClick={() => switchTab('pending')}
            >
              Pending ({applications.filter(a => a?.status === 'pending').length})
            </button>
            <button
              className={`view-toggle-btn ${activeTab === 'approved' ? 'active' : ''}`}
              onClick={() => switchTab('approved')}
            >
              Approved ({applications.filter(a => a?.status === 'approved').length})
            </button>
            <button
              className={`view-toggle-btn ${activeTab === 'rejected' ? 'active' : ''}`}
              onClick={() => switchTab('rejected')}
            >
              Rejected ({applications.filter(a => a?.status === 'rejected').length})
            </button>
          </div>

          {/* Search */}
          <div className="search-input">
            <LuSearch />
            <input
              type="text"
              placeholder="Search applications..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {activeTab === 'pending' && checkedCount > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: 'var(--space-md)', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)' }}>
          <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>{checkedCount} selected</span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn-secondary" onClick={() => setCheckedIds(new Set())} disabled={bulkRejecting}>Clear</button>
            <button
              type="button"
              onClick={handleBulkReject}
              disabled={bulkRejecting}
              style={{ background: 'var(--color-urgent)', color: '#fff', border: 'none', borderRadius: '8px', padding: '8px 14px', fontWeight: 600, fontSize: '0.82rem', cursor: bulkRejecting ? 'not-allowed' : 'pointer', opacity: bulkRejecting ? 0.6 : 1, display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <LuX size={14} /> {bulkRejecting ? 'Rejecting…' : `Reject ${checkedCount}`}
            </button>
          </div>
        </div>
      )}

      <div className="admin-table-container">
        <table className="admin-table">
          <thead className="admin-table-header">
            <tr>
              {activeTab === 'pending' && (
                <th style={{ width: '36px' }}>
                  <input
                    type="checkbox"
                    aria-label="Select all visible applications"
                    checked={allVisibleChecked}
                    onChange={toggleAllVisible}
                    disabled={visiblePendingIds.length === 0}
                  />
                </th>
              )}
              <th>Full Name</th>
              <th>City</th>
              <th>Branch</th>
              <th>Department</th>
              <th>Date</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((app) => (
              <tr key={app.id} className="admin-table-row" style={{ cursor: 'pointer' }} onClick={() => setSelectedApp(app)}>
                {activeTab === 'pending' && (
                  <td onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${app.name || 'application'}`}
                      checked={checkedIds.has(app.id)}
                      onChange={() => toggleChecked(app.id)}
                    />
                  </td>
                )}
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '50%',
                      background: 'rgba(156, 27, 47, 0.1)',
                      color: 'var(--accent-start)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 600,
                      fontSize: '0.85rem'
                    }}>
                      {app.name ? app.name.charAt(0).toUpperCase() : '?'}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                      <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{app.name || '—'}</span>
                      {dupesById.has(app.id) && (
                        <span
                          title="Matches someone already on record — open to review"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.7rem', fontWeight: 600, color: isNameOnly(dupesById.get(app.id)) ? 'var(--color-medium)' : 'var(--color-urgent)' }}
                        >
                          <LuTriangleAlert size={11} /> {isNameOnly(dupesById.get(app.id)) ? 'Same name on record' : 'Possible duplicate'}
                        </span>
                      )}
                      {app.status !== 'pending' && decisions.has(app.id) && (
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{decisionText(app.id)}</span>
                      )}
                    </div>
                  </div>
                </td>
                <td>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}>
                    <LuMapPin size={12} style={{ color: 'var(--text-muted)' }} />
                    {app.city || '—'}
                  </span>
                </td>
                <td>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{app.branch || '—'}</span>
                </td>
                <td>
                  <span style={{
                    fontSize: '0.72rem',
                    background: 'var(--bg-tertiary)',
                    padding: '2px 8px',
                    borderRadius: '4px',
                    fontWeight: 500
                  }}>
                    {app.department || '—'}
                  </span>
                </td>
                <td>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}>
                    <LuCalendarDays size={12} style={{ color: 'var(--text-muted)' }} />
                    {formatDate(app.date)}
                  </span>
                </td>
                <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                  <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                    {app.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); openApproveModal(app); }}
                          style={{
                            background: 'var(--accent-start)',
                            color: '#ffffff',
                            border: 'none',
                            padding: '6px 12px',
                            borderRadius: '6px',
                            fontWeight: 600,
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                          title="Approve Applicant"
                        >
                          <LuCheck size={14} /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleReject(app); }}
                          disabled={rejectingId === app.id}
                          style={{
                            background: 'var(--bg-card)',
                            color: 'var(--text-secondary)',
                            border: '1px solid var(--border-subtle)',
                            padding: '6px 12px',
                            borderRadius: '6px',
                            fontWeight: 600,
                            fontSize: '0.78rem',
                            cursor: rejectingId === app.id ? 'not-allowed' : 'pointer',
                            opacity: rejectingId === app.id ? 0.6 : 1,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                          title="Reject Request"
                        >
                          <LuX size={14} /> {rejectingId === app.id ? 'Rejecting…' : 'Reject'}
                        </button>
                      </>
                    )}
                    {app.status !== 'pending' && (
                      <span title={app.status === 'rejected' && app.rejectionReason ? `Reason: ${app.rejectionReason}` : undefined} style={{
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        color: app.status === 'approved' ? 'var(--color-done)' : 'var(--color-urgent)',
                        paddingRight: '12px'
                      }}>
                        {app.status}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={activeTab === 'pending' ? 7 : 6} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                  No applications found in this queue.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Inspect Application Modal (hidden while the approval modal is open) */}
      <Modal
        isOpen={!!selectedApp && !approvalModalOpen}
        onClose={() => setSelectedApp(null)}
        title="Application Review"
      >
        {selectedApp && (
          <div className="modal-body" style={{ minWidth: '320px', maxWidth: '520px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '18px' }}>
              {selectedApp.avatar ? (
                <img src={selectedApp.avatar} alt={selectedApp.name} style={{ width: '48px', height: '48px', borderRadius: '12px', objectFit: 'cover', flexShrink: 0 }} />
              ) : (
                <div style={{
                  width: '48px', height: '48px', borderRadius: '12px',
                  background: 'rgba(156, 27, 47, 0.1)', color: 'var(--accent-start)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontWeight: 700, fontSize: '1.2rem', flexShrink: 0
                }}>
                  {getInitials(selectedApp.name)}
                </div>
              )}
              <div>
                <h3 style={{ fontSize: '1.1rem', margin: 0, fontWeight: 650 }}>{selectedApp.name || '—'}</h3>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  {[selectedApp.role, selectedApp.department].filter(Boolean).join(' · ') || selectedApp.email}
                </p>
              </div>
            </div>

            {/* Everything the applicant filled in */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', background: 'var(--bg-secondary)', padding: '16px', borderRadius: '8px', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
              <Detail label="Email" value={selectedApp.email} />
              <Detail label="Username" value={selectedApp.username ? `@${String(selectedApp.username).replace(/^@/, '')}` : ''} />
              <Detail label="Telegram" value={selectedApp.telegram ? `@${String(selectedApp.telegram).replace(/^@/, '')}` : ''} />
              <Detail label="Phone" value={selectedApp.phone} />
              <Detail label="Birth Date" value={formatDate(selectedApp.birthDate)} />
              <Detail label="City" value={selectedApp.city} />
              <Detail label="Branch" value={selectedApp.branch} />
              <Detail label="Department" value={selectedApp.department} />
              <Detail label="Role" value={selectedApp.role} />
              <Detail label="Reports To" value={getMemberName(selectedApp.reportsTo)} />
              <Detail label="Current School" value={selectedApp.currentSchool} />
              <Detail label="Dream University" value={selectedApp.dreamUniversity} />
              <Detail label="Major / Faculty" value={selectedApp.major || selectedApp.faculty} />
              <Detail label="Submitted" value={formatDate(selectedApp.date)} />
              <Detail
                label="Status"
                value={<span style={{ fontWeight: 650, textTransform: 'capitalize', color: selectedApp.status === 'approved' ? 'var(--color-done)' : selectedApp.status === 'rejected' ? 'var(--color-urgent)' : 'var(--color-medium)' }}>{selectedApp.status}</span>}
              />
            </div>

            {selectedApp.status === 'pending' && <DuplicateWarning dupes={dupesById.get(selectedApp.id)} />}

            {selectedApp.status !== 'pending' && decisions.has(selectedApp.id) && (
              <p style={{ margin: '0 0 12px', fontSize: '0.8rem', color: 'var(--text-muted)' }}>{decisionText(selectedApp.id)}</p>
            )}

            {selectedApp.status === 'rejected' && (
              <div style={{ marginBottom: '16px', padding: '12px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', borderLeft: '3px solid var(--color-urgent)', background: 'var(--bg-secondary)' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '4px' }}>Rejection reason</div>
                <div style={{ fontSize: '0.85rem', color: selectedApp.rejectionReason ? 'var(--text-primary)' : 'var(--text-muted)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                  {selectedApp.rejectionReason || 'No reason recorded.'}
                </div>
              </div>
            )}

            {(toList(selectedApp.interests).length > 0 || toList(selectedApp.skills).length > 0) && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '16px' }}>
                {[['Interests', selectedApp.interests], ['Skills', selectedApp.skills]].map(([label, raw]) => {
                  const items = toList(raw);
                  if (items.length === 0) return null;
                  return (
                    <div key={label}>
                      <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '6px' }}>{label}</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {items.map((it, i) => (
                          <span key={i} style={{ fontSize: '0.75rem', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', padding: '3px 10px', borderRadius: '999px', fontWeight: 500 }}>{it}</span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {(selectedApp.socialLinks?.linkedin || selectedApp.linkedin || selectedApp.socialLinks?.instagram || selectedApp.instagram) && (
              <div style={{ display: 'flex', gap: '16px', marginBottom: '20px', flexWrap: 'wrap' }}>
                {(selectedApp.socialLinks?.linkedin || selectedApp.linkedin) && (
                  <a href={safeUrl(selectedApp.socialLinks?.linkedin || selectedApp.linkedin)} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.82rem', color: 'var(--accent-start)', fontWeight: 600, textDecoration: 'none' }}>LinkedIn ↗</a>
                )}
                {(selectedApp.socialLinks?.instagram || selectedApp.instagram) && (
                  <a href={safeUrl(selectedApp.socialLinks?.instagram || selectedApp.instagram)} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.82rem', color: 'var(--accent-start)', fontWeight: 600, textDecoration: 'none' }}>Instagram ↗</a>
                )}
              </div>
            )}

            <div className="form-actions" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
              <button className="btn-secondary" onClick={() => setSelectedApp(null)}>Close</button>
              {selectedApp.status === 'pending' && (
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={() => handleReject(selectedApp)}
                    disabled={rejectingId === selectedApp.id}
                    style={{
                      background: 'var(--bg-card)',
                      color: 'var(--color-urgent)',
                      border: '1px solid var(--border-subtle)',
                      padding: '8px 16px',
                      borderRadius: '6px',
                      fontWeight: 600,
                      fontSize: '0.85rem',
                      cursor: rejectingId === selectedApp.id ? 'not-allowed' : 'pointer',
                      opacity: rejectingId === selectedApp.id ? 0.6 : 1
                    }}
                  >
                    {rejectingId === selectedApp.id ? 'Rejecting…' : 'Reject'}
                  </button>
                  <button
                    onClick={() => openApproveModal(selectedApp)}
                    style={{
                      background: 'var(--accent-start)',
                      color: 'white',
                      border: 'none',
                      padding: '8px 16px',
                      borderRadius: '6px',
                      fontWeight: 600,
                      fontSize: '0.85rem',
                      cursor: 'pointer'
                    }}
                  >
                    Approve Request
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Pre-filled Approval Member Settings Modal */}
      <Modal
        isOpen={approvalModalOpen}
        onClose={closeApprovalModal}
        title="Approve Member Credentials"
      >
        <div className="modal-body" style={{ maxWidth: '500px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px', background: 'rgba(16, 185, 129, 0.06)', padding: '10px 14px', borderRadius: '6px', border: '1px solid rgba(16, 185, 129, 0.2)' }}>
            <LuUserCheck style={{ color: 'var(--color-done)' }} />
            <span style={{ fontSize: '0.8rem', color: '#065f46', fontWeight: 500 }}>
              Convert registration request into a Student Union Team staff member profile.
            </span>
          </div>

          {approvingApp && <DuplicateWarning dupes={dupesById.get(approvingApp.id)} />}

          <div className="form-row">
            <div className="form-group">
              <label>Name</label>
              <input className="form-input" value={approvalForm.name || ''} onChange={(e) => handleApprovalChange('name', e.target.value)} />
            </div>
            <div className="form-group">
              <label>Role</label>
              <input className="form-input" value={approvalForm.role || ''} onChange={(e) => handleApprovalChange('role', e.target.value)} placeholder="e.g. Welfare Officer" />
            </div>
          </div>

          {String(approvalForm.role || '').trim().toLowerCase() === 'admin' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px', background: 'rgba(239, 68, 68, 0.08)', padding: '10px 14px', borderRadius: '6px', border: '1px solid rgba(239, 68, 68, 0.3)' }}>
              <LuTriangleAlert style={{ color: '#dc2626', flexShrink: 0 }} />
              <span style={{ fontSize: '0.8rem', color: '#b91c1c', fontWeight: 600 }}>
                Role “Admin” grants full administrator access. Only set this for trusted executives.
              </span>
            </div>
          )}

          <div className="form-group" style={{ marginBottom: '16px' }}>
            <label>Department</label>
            <select className="form-select" value={approvalForm.department || ''} onChange={(e) => handleApprovalChange('department', e.target.value)}>
              <option value="">Select department</option>
              {departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
            </select>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>University Email</label>
              <input className="form-input" type="email" value={approvalForm.email || ''} onChange={(e) => handleApprovalChange('email', e.target.value)} />
            </div>
            <div className="form-group">
              <label>Phone Number</label>
              <input className="form-input" value={approvalForm.phone || ''} onChange={(e) => handleApprovalChange('phone', e.target.value)} placeholder="+44 7700 ..." />
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: '16px' }}>
            <label>Staff Username</label>
            <input className="form-input" value={approvalForm.username || ''} onChange={(e) => handleApprovalChange('username', e.target.value)} />
          </div>

          <div className="form-group" style={{ marginBottom: '16px' }}>
            <label>Faculty</label>
            <input className="form-input" value={approvalForm.faculty || ''} onChange={(e) => handleApprovalChange('faculty', e.target.value)} placeholder="e.g. Engineering" />
          </div>

          <div className="form-group">
            <label>Reports To</label>
            <select className="form-select" value={approvalForm.reportsTo || ''} onChange={(e) => handleApprovalChange('reportsTo', e.target.value)}>
              <option value="">None (Top level)</option>
              {managerGroups.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.role ? ` (${m.role})` : ''}</option>)}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="form-actions" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginTop: '16px' }}>
            <button className="btn-secondary" onClick={closeApprovalModal} disabled={approving}>Cancel</button>
            <button
              className="btn-primary"
              onClick={handleConfirmApproval}
              disabled={approving}
              style={{ background: 'var(--accent-start)', border: 'none', color: 'white', opacity: approving ? 0.7 : 1, cursor: approving ? 'not-allowed' : 'pointer' }}
            >
              {approving ? 'Approving…' : 'Complete Approval'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
