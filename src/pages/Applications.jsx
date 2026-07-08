import { useState, useMemo } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { LuCheck, LuX, LuSearch, LuUserCheck, LuMapPin, LuCalendarDays } from 'react-icons/lu';
import Modal from '../components/Modal';
import { useData } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { generateId, getInitials } from '../utils/helpers';

// Normalize a comma-string-or-array field (interests/skills) into an array.
const toList = (v) => (Array.isArray(v)
  ? v.filter(Boolean)
  : (typeof v === 'string' && v.trim() ? v.split(',').map((s) => s.trim()).filter(Boolean) : []));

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

export default function Applications() {
  const {
    applications = [],
    members = [],
    approveMember,
    rejectApplication,
    departments = [],
    currentUser
  } = useData();

  const navigate = useNavigate();
  const { notify, promptText } = useNotify();
  const [activeTab, setActiveTab] = useState('pending'); // 'pending' | 'approved' | 'rejected' | 'members'
  const [search, setSearch] = useState('');
  const [selectedApp, setSelectedApp] = useState(null);

  // Approval Modal & Form State. `approvingApp` is kept separate from
  // `selectedApp` (the inspect modal) so approving from the table row never
  // pops the review modal open.
  const [approvalModalOpen, setApprovalModalOpen] = useState(false);
  const [approvingApp, setApprovingApp] = useState(null);
  const [approvalForm, setApprovalForm] = useState({});
  const [approving, setApproving] = useState(false);

  const closeApprovalModal = () => {
    setApprovalModalOpen(false);
    setApprovingApp(null);
  };

  const handleReject = async (app) => {
    const reason = await promptText({
      title: `Reject ${app.name || 'applicant'}?`,
      message: 'Optionally add a reason for rejection (the applicant will be emailed). Leave blank to skip.',
      placeholder: 'Reason for rejection…',
      multiline: true,
      confirmText: 'Reject',
      cancelText: 'Cancel',
    });
    if (reason === null) return; // cancelled
    try {
      await rejectApplication(app.id, reason.trim());
      setSelectedApp(null);
      notify(`${app.name || 'Application'} was rejected.`, 'success');
    } catch (err) {
      console.error('Reject failed:', err);
      notify('Failed to reject: ' + (err.message || 'Please try again.'), 'error');
    }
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
      role: app.role || 'Officer',
      phone: app.phone || '',
      faculty: app.faculty || '',
      skills: app.skills || ''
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
    const memberData = {
      ...approvingApp,
      name: approvalForm.name.trim(),
      email: approvalForm.email.trim(),
      username: approvalForm.username.trim(),
      department: approvalForm.department,
      role: approvalForm.role || 'Officer',
      phone: approvalForm.phone.trim(),
      faculty: approvalForm.faculty.trim(),
      reportsTo: approvalForm.reportsTo || approvingApp.reportsTo || null,
      skills: toList(approvalForm.skills).length ? toList(approvalForm.skills) : toList(approvingApp.skills),
      telegram: approvingApp.telegram || '',
      city: approvingApp.city || 'Tashkent',
      branch: approvingApp.branch || 'Main Campus',
      birthDate: approvingApp.birthDate || '',
      currentSchool: approvingApp.currentSchool || '',
      dreamUniversity: approvingApp.dreamUniversity || '',
      major: approvingApp.major || approvalForm.faculty.trim() || '',
      interests: Array.isArray(approvingApp.interests) ? approvingApp.interests : [],
      socialLinks: approvingApp.socialLinks || { linkedin: '', instagram: '' },
      avatar: approvingApp.avatar || '',
      joinDate: approvingApp.joinDate || approvingApp.date || new Date().toISOString().split('T')[0],
    };
    // These are set server-side by approveMember; don't send them.
    delete memberData.status;
    delete memberData.isAdmin;
    delete memberData.createdAt;
    delete memberData.emailLowerCase;

    setApproving(true);
    try {
      await approveMember(approvingApp.id, memberData);
      closeApprovalModal();
      setSelectedApp(null);
      notify(`${memberData.name || 'Applicant'} approved and added to the team.`, 'success');
    } catch (err) {
      console.error('Approval failed:', err);
      notify('Approval failed: ' + (err.message || 'Please try again.'), 'error');
    } finally {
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

  const filteredMembers = useMemo(() => {
    const list = Array.isArray(members) ? members : [];
    const q = search.toLowerCase();
    return list.filter((m) => m && (
      (m.name || '').toLowerCase().includes(q) ||
      (m.email || '').toLowerCase().includes(q) ||
      (m.department || '').toLowerCase().includes(q) ||
      (m.role || '').toLowerCase().includes(q)
    )).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [members, search]);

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

  if (!currentUser?.isAdmin) {
    return <Navigate to="/app" replace />;
  }

  return (
    <div style={{ animation: 'fadeIn 0.3s ease' }}>
      <div className="page-header" style={{ marginBottom: 'var(--space-lg)' }}>
        <h1>Leadership & Officer Applications</h1>
        <p>Review internal committee and leadership applications submitted by student union members.</p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)', marginBottom: 'var(--space-lg)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-md)' }}>
          {/* Tabs */}
          <div className="view-toggle" style={{ margin: 0 }}>
            <button
              className={`view-toggle-btn ${activeTab === 'pending' ? 'active' : ''}`}
              onClick={() => setActiveTab('pending')}
            >
              Pending ({applications.filter(a => a?.status === 'pending').length})
            </button>
            <button
              className={`view-toggle-btn ${activeTab === 'approved' ? 'active' : ''}`}
              onClick={() => setActiveTab('approved')}
            >
              Approved ({applications.filter(a => a?.status === 'approved').length})
            </button>
            <button
              className={`view-toggle-btn ${activeTab === 'rejected' ? 'active' : ''}`}
              onClick={() => setActiveTab('rejected')}
            >
              Rejected ({applications.filter(a => a?.status === 'rejected').length})
            </button>
            <button
              className={`view-toggle-btn ${activeTab === 'members' ? 'active' : ''}`}
              onClick={() => setActiveTab('members')}
            >
              Members ({members.length})
            </button>
          </div>

          {/* Search */}
          <div className="search-input">
            <LuSearch />
            <input
              type="text"
              placeholder={activeTab === 'members' ? 'Search members...' : 'Search applications...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {activeTab !== 'members' ? (
      <div className="admin-table-container">
        <table className="admin-table">
          <thead className="admin-table-header">
            <tr>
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
                    <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{app.name || '—'}</span>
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
                          style={{
                            background: '#ffffff',
                            color: 'var(--text-secondary)',
                            border: '1px solid var(--border-subtle)',
                            padding: '6px 12px',
                            borderRadius: '6px',
                            fontWeight: 600,
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                          title="Reject Request"
                        >
                          <LuX size={14} /> Reject
                        </button>
                      </>
                    )}
                    {app.status !== 'pending' && (
                      <span style={{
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
                <td colSpan="6" style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                  No applications found in this queue.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      ) : (
      <div className="admin-table-container">
        <table className="admin-table">
          <thead className="admin-table-header">
            <tr>
              <th>Avatar</th>
              <th>Name</th>
              <th>Department</th>
              <th>Branch</th>
              <th>Number</th>
              <th>Major</th>
              <th>Dream Uni</th>
            </tr>
          </thead>
          <tbody>
            {filteredMembers.map((m) => (
              <tr key={m.id} className="admin-table-row" style={{ cursor: 'pointer' }} onClick={() => navigate(`/app/profile/${m.id}`)}>
                <td>
                  {m.avatar ? (
                    <img src={m.avatar} alt={m.name} style={{ width: '34px', height: '34px', borderRadius: '50%', objectFit: 'cover', display: 'block' }} />
                  ) : (
                    <div style={{ width: '34px', height: '34px', borderRadius: '50%', background: 'var(--accent-start)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.8rem' }}>
                      {getInitials(m.name)}
                    </div>
                  )}
                </td>
                <td>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{m.name}</div>
                  {m.role && <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{m.role}</div>}
                </td>
                <td>{m.department || 'General'}</td>
                <td>{m.branch || '-'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{m.phone || '-'}</td>
                <td>{m.major || m.faculty || '-'}</td>
                <td>{m.dreamUniversity || '-'}</td>
              </tr>
            ))}
            {filteredMembers.length === 0 && (
              <tr>
                <td colSpan="7" style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                  No members found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      )}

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
                  <a href={selectedApp.socialLinks?.linkedin || selectedApp.linkedin} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.82rem', color: 'var(--text-accent)', fontWeight: 600, textDecoration: 'none' }}>LinkedIn ↗</a>
                )}
                {(selectedApp.socialLinks?.instagram || selectedApp.instagram) && (
                  <a href={selectedApp.socialLinks?.instagram || selectedApp.instagram} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.82rem', color: 'var(--text-accent)', fontWeight: 600, textDecoration: 'none' }}>Instagram ↗</a>
                )}
              </div>
            )}

            <div className="form-actions" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
              <button className="btn-secondary" onClick={() => setSelectedApp(null)}>Close</button>
              {selectedApp.status === 'pending' && (
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={() => handleReject(selectedApp)}
                    style={{
                      background: '#ffffff',
                      color: 'var(--color-urgent)',
                      border: '1px solid var(--border-subtle)',
                      padding: '8px 16px',
                      borderRadius: '6px',
                      fontWeight: 600,
                      fontSize: '0.85rem',
                      cursor: 'pointer'
                    }}
                  >
                    Reject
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
              {members.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.role})</option>)}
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
