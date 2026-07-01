import { useState, useMemo } from 'react';
import { LuCheck, LuX, LuSearch, LuUserCheck, LuMail, LuCalendarDays } from 'react-icons/lu';
import Modal from '../components/Modal';
import { useData } from '../context/DataContext';

export default function Applications() {
  const {
    applications = [],
    saveApplication,
    members = [],
    saveMember,
    departments = []
  } = useData();

  const [activeTab, setActiveTab] = useState('pending'); // 'pending' | 'approved' | 'rejected'
  const [search, setSearch] = useState('');
  const [selectedApp, setSelectedApp] = useState(null);

  // Approval Modal & Form State
  const [approvalModalOpen, setApprovalModalOpen] = useState(false);
  const [approvalForm, setApprovalForm] = useState({});

  const generateId = (prefix) => `${prefix}-${Date.now()}`;

  const handleStatusChange = (app, status) => {
    saveApplication({ ...app, status });
  };

  const openApproveModal = (app) => {
    const emailPrefix = app.email ? app.email.split('@')[0].trim().toLowerCase() : '';
    const cleanName = (app.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const generatedUsername = emailPrefix || cleanName || 'member';

    setApprovalForm({
      appId: app.id,
      name: app.name,
      email: app.email,
      department: app.department,
      role: 'Officer',
      level: '3', // Default: Member
      username: generatedUsername,
      password: 'member123',
      phone: '',
      bio: `Joined via public Student Union application. Interest: ${app.reason || 'None provided'}`,
      skills: '',
      year: '1st Year',
      faculty: '',
      reportsTo: ''
    });
    setApprovalModalOpen(true);
  };

  const handleApprovalChange = (field, val) => {
    setApprovalForm((prev) => ({ ...prev, [field]: val }));
  };

  const handleConfirmApproval = () => {
    // 1. Create and save new member
    const newMember = {
      id: generateId('member'),
      name: approvalForm.name,
      role: approvalForm.role,
      department: approvalForm.department,
      level: parseInt(approvalForm.level),
      email: approvalForm.email,
      phone: approvalForm.phone,
      username: approvalForm.username.trim() || 'member',
      password: approvalForm.password || 'member123',
      bio: approvalForm.bio,
      skills: approvalForm.skills
        ? approvalForm.skills.split(',').map((s) => s.trim()).filter(Boolean)
        : [],
      year: approvalForm.year,
      faculty: approvalForm.faculty,
      reportsTo: approvalForm.reportsTo || null,
      avatar: '',
      socialLinks: { linkedin: '', instagram: '' },
      joinDate: new Date().toISOString().split('T')[0]
    };

    saveMember(newMember);

    // 2. Mark application as approved
    const originalApp = applications.find((a) => a.id === approvalForm.appId);
    if (originalApp) {
      saveApplication({ ...originalApp, status: 'approved' });
    }

    setApprovalModalOpen(false);
    setSelectedApp(null);
    alert(`Successfully approved application! ${newMember.name} has been added to the team list.`);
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

  return (
    <div style={{ animation: 'fadeIn 0.3s ease' }}>
      <div className="page-header" style={{ marginBottom: 'var(--space-lg)' }}>
        <h1>Registration Requests</h1>
        <p>Review and manage student applications to join the Student Union Team organization.</p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)', marginBottom: 'var(--space-lg)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-md)' }}>
          {/* Tabs */}
          <div className="view-toggle" style={{ margin: 0 }}>
            <button
              className={`view-toggle-btn ${activeTab === 'pending' ? 'active' : ''}`}
              onClick={() => setActiveTab('pending')}
            >
              Pending ({applications.filter(a => a.status === 'pending').length})
            </button>
            <button
              className={`view-toggle-btn ${activeTab === 'approved' ? 'active' : ''}`}
              onClick={() => setActiveTab('approved')}
            >
              Approved ({applications.filter(a => a.status === 'approved').length})
            </button>
            <button
              className={`view-toggle-btn ${activeTab === 'rejected' ? 'active' : ''}`}
              onClick={() => setActiveTab('rejected')}
            >
              Rejected ({applications.filter(a => a.status === 'rejected').length})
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

      <div className="admin-table-container">
        <table className="admin-table">
          <thead className="admin-table-header">
            <tr>
              <th>Applicant</th>
              <th>Email</th>
              <th>Department</th>
              <th>Submitted Date</th>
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
                    <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{app.name}</span>
                  </div>
                </td>
                <td>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}>
                    <LuMail size={12} style={{ color: 'var(--text-muted)' }} />
                    {app.email}
                  </span>
                </td>
                <td>
                  <span style={{
                    fontSize: '0.72rem',
                    background: 'var(--bg-tertiary)',
                    padding: '2px 8px',
                    borderRadius: '4px',
                    fontWeight: 500
                  }}>
                    {app.department}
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
                          onClick={() => openApproveModal(app)}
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
                          onClick={() => handleStatusChange(app, 'rejected')}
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
                        textTransform: 'uppercase',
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
                <td colSpan="5" style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                  No applications found in this queue.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Inspect Application Modal */}
      <Modal
        isOpen={!!selectedApp}
        onClose={() => setSelectedApp(null)}
        title="Application Review"
      >
        {selectedApp && (
          <div className="modal-body" style={{ minWidth: '320px', maxWidth: '480px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '18px' }}>
              <div style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                background: 'rgba(156, 27, 47, 0.1)',
                color: 'var(--accent-start)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: '1.2rem'
              }}>
                {selectedApp.name ? selectedApp.name.charAt(0).toUpperCase() : '?'}
              </div>
              <div>
                <h3 style={{ fontSize: '1.1rem', margin: 0, fontWeight: 650 }}>{selectedApp.name}</h3>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{selectedApp.email}</p>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', background: 'var(--bg-secondary)', padding: '14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', marginBottom: '18px' }}>
              <div style={{ display: 'flex', gap: '8px', fontSize: '0.82rem' }}>
                <span style={{ fontWeight: 600, color: 'var(--text-primary)', width: '90px' }}>Department:</span>
                <span style={{ color: 'var(--text-secondary)' }}>{selectedApp.department}</span>
              </div>
              <div style={{ display: 'flex', gap: '8px', fontSize: '0.82rem' }}>
                <span style={{ fontWeight: 600, color: 'var(--text-primary)', width: '90px' }}>Submitted:</span>
                <span style={{ color: 'var(--text-secondary)' }}>{formatDate(selectedApp.date)}</span>
              </div>
              {selectedApp.ip && (
                <div style={{ display: 'flex', gap: '8px', fontSize: '0.82rem' }}>
                  <span style={{ fontWeight: 600, color: 'var(--text-primary)', width: '90px' }}>IP Address:</span>
                  <span style={{ color: 'var(--text-secondary)', fontFamily: 'monospace' }}>{selectedApp.ip}</span>
                </div>
              )}
              <div style={{ display: 'flex', gap: '8px', fontSize: '0.82rem' }}>
                <span style={{ fontWeight: 600, color: 'var(--text-primary)', width: '90px' }}>Status:</span>
                <span style={{
                  fontWeight: 650,
                  textTransform: 'uppercase',
                  color: selectedApp.status === 'approved' ? 'var(--color-done)' : selectedApp.status === 'rejected' ? 'var(--color-urgent)' : 'var(--color-medium)'
                }}>
                  {selectedApp.status}
                </span>
              </div>
            </div>

            <div style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '6px', letterSpacing: '0.5px' }}>
                Statement of Interest
              </label>
              <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', background: 'var(--bg-primary)', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '12px', lineHeight: '1.6', minHeight: '80px', whiteSpace: 'pre-wrap' }}>
                {selectedApp.reason || 'No statement provided by the applicant.'}
              </div>
            </div>

            <div className="form-actions" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
              <button className="btn-secondary" onClick={() => setSelectedApp(null)}>Close</button>
              {selectedApp.status === 'pending' && (
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={() => handleStatusChange(selectedApp, 'rejected')}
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
        onClose={() => setApprovalModalOpen(false)}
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

          <div className="form-row">
            <div className="form-group">
              <label>Department</label>
              <select className="form-select" value={approvalForm.department || ''} onChange={(e) => handleApprovalChange('department', e.target.value)}>
                <option value="">Select department</option>
                {departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>Hierarchy Level</label>
              <select className="form-select" value={approvalForm.level || '3'} onChange={(e) => handleApprovalChange('level', e.target.value)}>
                <option value="0">0 — President</option>
                <option value="1">1 — Vice President</option>
                <option value="2">2 — Department Head</option>
                <option value="3">3 — Team Member</option>
              </select>
            </div>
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

          <div className="form-row">
            <div className="form-group">
              <label>Staff Username</label>
              <input className="form-input" value={approvalForm.username || ''} onChange={(e) => handleApprovalChange('username', e.target.value)} />
            </div>
            <div className="form-group">
              <label>Staff Password</label>
              <input className="form-input" type="text" value={approvalForm.password || ''} onChange={(e) => handleApprovalChange('password', e.target.value)} />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Year</label>
              <select className="form-select" value={approvalForm.year || ''} onChange={(e) => handleApprovalChange('year', e.target.value)}>
                <option value="1st Year">1st Year</option>
                <option value="2nd Year">2nd Year</option>
                <option value="3rd Year">3rd Year</option>
                <option value="4th Year">4th Year</option>
              </select>
            </div>
            <div className="form-group">
              <label>Faculty</label>
              <input className="form-input" value={approvalForm.faculty || ''} onChange={(e) => handleApprovalChange('faculty', e.target.value)} placeholder="e.g. Engineering" />
            </div>
          </div>

          <div className="form-group">
            <label>Reports To</label>
            <select className="form-select" value={approvalForm.reportsTo || ''} onChange={(e) => handleApprovalChange('reportsTo', e.target.value)}>
              <option value="">None (Top level)</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.role})</option>)}
            </select>
          </div>

          <div className="form-actions" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', marginTop: '16px' }}>
            <button className="btn-secondary" onClick={() => setApprovalModalOpen(false)}>Cancel</button>
            <button
              className="btn-primary"
              onClick={handleConfirmApproval}
              style={{ background: 'var(--accent-start)', border: 'none', color: 'white' }}
            >
              Complete Approval
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
