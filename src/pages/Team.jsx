import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuSearch, LuPlus, LuTriangleAlert, LuPencil, LuTrash2 } from 'react-icons/lu';
import TeamCard from '../components/TeamCard';
import OrgChart from '../components/OrgChart';
import Modal from '../components/Modal';
import TagInput from '../components/TagInput';
import { useData } from '../context/DataContext';
import { getInitials, generateId, getMissingFields, isValidEmail } from '../utils/helpers';
import { canReassign } from '../utils/orgChart';

export default function Team() {
  const {
    members,
    saveMember: saveMemberCtx,
    deleteMember: delMemberCtx,
    batchUpdateMembers,
    departments = [],
    saveDepartment,
    deleteDepartment,
    settings = {},
    currentUser
  } = useData();

  const cities = useMemo(() => {
    const fromSettings = settings.registration?.cities || settings.cities || [];
    const fromMembers = members.map(m => m && m.city).filter(Boolean);
    const combined = Array.from(new Set([...fromSettings, ...fromMembers])).filter(Boolean);
    return combined.length > 0 ? combined : ['Tashkent'];
  }, [settings, members]);

  const branches = useMemo(() => {
    const fromSettings = settings.registration?.branches || settings.branches || [];
    const fromMembers = members.map(m => m && m.branch).filter(Boolean);
    const combined = Array.from(new Set([...fromSettings, ...fromMembers])).filter(Boolean);
    return combined.length > 0 ? combined : ['Main Campus'];
  }, [settings, members]);

  const [activeDept, setActiveDept] = useState('All');
  const [selectedBranch, setSelectedBranch] = useState('All');
  const [selectedCity, setSelectedCity] = useState('All');
  const [search, setSearch] = useState('');
  const [view, setView] = useState('grid'); // 'list' | 'grid'
  const navigate = useNavigate();

  useEffect(() => {
    if (!currentUser?.isAdmin && view === 'list') {
      setView('grid');
    }
  }, [currentUser, view]);

  // Member Modals & Form State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');

  // Departments Modal & Form State
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState(null);
  const [deptNameForm, setDeptNameForm] = useState('');

  const resetForm = () => { setForm({}); setFormError(''); };

  // MEMBER HANDLERS
  const openAdd = () => {
    setEditingItem(null);
    resetForm();
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setEditingItem(item);
    const toArray = (val) => Array.isArray(val)
      ? val
      : (val ? String(val).split(',').map((s) => s.trim()).filter(Boolean) : []);
    setForm({
      ...item,
      skills: toArray(item.skills),
      interests: toArray(item.interests),
      linkedin: item.socialLinks?.linkedin || '',
      instagram: item.socialLinks?.instagram || ''
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = () => {
    // Structural fields must be present so we never create a broken member
    // record. (Academic/personal details stay optional here — the member fills
    // those in via their own profile, which enforces them.)
    const missing = getMissingFields(form, [
      { key: 'name', label: 'Name' },
      { key: 'email', label: 'Email' },
      { key: 'role', label: 'Role' },
      { key: 'department', label: 'Department' },
      { key: 'city', label: 'City' },
      { key: 'branch', label: 'Branch' },
    ]);
    if (missing.length > 0) {
      setFormError(`Please fill in all required fields: ${missing.join(', ')}.`);
      return;
    }
    if (!isValidEmail(form.email)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    setFormError('');

    const emailPrefix = form.email ? form.email.split('@')[0].trim().toLowerCase() : '';
    const cleanName = (form.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const generatedUsername = emailPrefix || cleanName || 'member';

    const member = {
      ...form,
      id: editingItem ? editingItem.id : generateId('member'),
      username: (form.username || '').trim() || generatedUsername,
      isAdmin: Boolean(form.role === 'Admin' || form.role === 'President' || form.role === 'Master Admin' || form.isAdmin === true || form.email?.toLowerCase() === 'admin@su.edu' || form.username?.toLowerCase() === 'admin'),
      skills: Array.isArray(form.skills)
        ? form.skills
        : (typeof form.skills === 'string' ? form.skills.split(',').map((s) => s.trim()).filter(Boolean) : []),
      interests: Array.isArray(form.interests)
        ? form.interests
        : (typeof form.interests === 'string' ? form.interests.split(',').map((s) => s.trim()).filter(Boolean) : []),
      avatar: form.avatar || '',
      socialLinks: { linkedin: form.linkedin || '', instagram: form.instagram || '' },
      joinDate: form.joinDate || new Date().toISOString().split('T')[0],
      reportsTo: form.reportsTo || null,
    };
    saveMemberCtx(member);
    setModalOpen(false);
    resetForm();
  };

  const handleDelete = () => {
    if (!deleteConfirm) return;
    delMemberCtx(deleteConfirm);
    setDeleteConfirm(null);
  };

  // Reassign `dragged`'s manager to `targetId` (null = make top-level). Cycle-
  // safe — refuses to make someone report to one of their own reports, which
  // would orphan a whole branch off-screen. Shared by the Grid drag and the Org
  // Chart drag. The guard lives in ../utils/orgChart (canReassign) so it's unit-
  // tested and identical to the one the Org Chart uses.
  const handleReassignManager = (draggedId, targetId) => {
    if (!canReassign(members, draggedId, targetId)) return;
    const dragged = members.find((m) => m.id === draggedId);
    saveMemberCtx({ ...dragged, reportsTo: targetId || null });
  };

  // DEPARTMENT CRUD HANDLERS
  const handleSaveDept = () => {
    if (!deptNameForm.trim()) return;
    const newName = deptNameForm.trim();

    if (editingDept && editingDept.name !== newName) {
      const affectedMembers = members
        .filter((m) => m.department === editingDept.name)
        .map((m) => ({ ...m, department: newName }));
      if (affectedMembers.length > 0) {
        batchUpdateMembers(affectedMembers);
      }
    }

    const dept = {
      id: editingDept ? editingDept.id : generateId('dept'),
      name: newName
    };
    saveDepartment(dept);
    setEditingDept(null);
    setDeptNameForm('');
  };

  const handleEditDept = (dept) => {
    setEditingDept(dept);
    setDeptNameForm(dept.name);
  };

  const handleDeleteDept = (deptId) => {
    const deptToDelete = departments.find((d) => d.id === deptId);
    if (deptToDelete) {
      const affectedMembers = members
        .filter((m) => m.department === deptToDelete.name)
        .map((m) => ({ ...m, department: '' }));
      if (affectedMembers.length > 0) {
        batchUpdateMembers(affectedMembers);
      }
    }
    deleteDepartment(deptId);
  };

  const deptFilters = useMemo(() => {
    const list = Array.isArray(departments) ? departments.map(d => d.name) : [];
    const uniqueDepts = Array.from(new Set(list));
    const filters = ['All'];
    if (currentUser?.department) {
      filters.push('My Department');
    }
    return [...filters, ...uniqueDepts];
  }, [departments, currentUser]);

  const filtered = useMemo(() => {
    return members.filter((m) => {
      const matchesDept =
        activeDept === 'All'
          ? true
          : activeDept === 'My Department'
          ? m.department === currentUser?.department
          : m.department === activeDept;
      const matchesBranch = selectedBranch === 'All' || m.branch === selectedBranch;
      const matchesCity = selectedCity === 'All' || m.city === selectedCity;
      const matchesSearch =
        (m.name || '').toLowerCase().includes(search.toLowerCase()) ||
        (m.role || '').toLowerCase().includes(search.toLowerCase()) ||
        (m.department || '').toLowerCase().includes(search.toLowerCase());
      return matchesDept && matchesBranch && matchesCity && matchesSearch;
    });
  }, [members, activeDept, selectedBranch, selectedCity, search, currentUser]);

  const sortedFiltered = useMemo(() => {
    return [...filtered].sort((a, b) => {
      const numA = parseInt((a.id || '').replace(/\D/g, ''), 10);
      const numB = parseInt((b.id || '').replace(/\D/g, ''), 10);
      if (!isNaN(numA) && !isNaN(numB) && numA !== numB) {
        return numA - numB;
      }
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [filtered]);

  // Descendants of the member being edited — excluded from the "Reports To"
  // options so an admin can't pick a report as a manager and create a cycle
  // (which would hide a whole branch of the org chart).
  const reportsToDescendants = useMemo(() => {
    const id = form.id;
    if (!id) return new Set();
    const childrenOf = new Map();
    members.forEach((m) => {
      if (m?.reportsTo) {
        if (!childrenOf.has(m.reportsTo)) childrenOf.set(m.reportsTo, []);
        childrenOf.get(m.reportsTo).push(m.id);
      }
    });
    const acc = new Set();
    const stack = [...(childrenOf.get(id) || [])];
    while (stack.length) {
      const cur = stack.pop();
      if (acc.has(cur)) continue;
      acc.add(cur);
      (childrenOf.get(cur) || []).forEach((c) => stack.push(c));
    }
    return acc;
  }, [members, form.id]);

  return (
    <div>
      <div className="page-header">
        <h1>Team & Organization</h1>
        <p>Meet the Student Union Team and explore our community across campuses.</p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)', marginBottom: 'var(--space-lg)' }}>
        {view !== 'org' && (
        <>
        <div className="team-filters" style={{ margin: 0 }}>
          {deptFilters.map((dept) => (
            <button
              key={dept}
              className={`filter-btn ${activeDept === dept ? 'active' : ''}`}
              onClick={() => setActiveDept(dept)}
              style={dept === 'My Department' ? { border: '1px solid var(--accent-start)', fontWeight: 600 } : {}}
            >
              {dept}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', padding: '10px 16px', background: 'var(--bg-secondary)', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Sort & Filter:</span>
          <select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            style={{
              padding: '6px 10px',
              borderRadius: '6px',
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-tertiary)',
              color: 'var(--text-primary)',
              fontSize: '0.82rem',
              fontWeight: 500,
              outline: 'none',
              cursor: 'pointer'
            }}
          >
            <option value="All">All Branches ({branches.length})</option>
            {branches.map(b => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>

          <select
            value={selectedCity}
            onChange={(e) => setSelectedCity(e.target.value)}
            style={{
              padding: '6px 10px',
              borderRadius: '6px',
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-tertiary)',
              color: 'var(--text-primary)',
              fontSize: '0.82rem',
              fontWeight: 500,
              outline: 'none',
              cursor: 'pointer'
            }}
          >
            <option value="All">All Cities ({cities.length})</option>
            {cities.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          {(selectedBranch !== 'All' || selectedCity !== 'All' || activeDept !== 'All' || search) && (
            <button
              onClick={() => {
                setSelectedBranch('All');
                setSelectedCity('All');
                setActiveDept('All');
                setSearch('');
              }}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--accent-start)',
                fontSize: '0.8rem',
                fontWeight: 600,
                cursor: 'pointer',
                padding: '4px 8px'
              }}
            >
              Reset Filters
            </button>
          )}
        </div>
        </>
        )}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-md)' }}>
          <div style={{ display: 'flex', gap: 'var(--space-md)', alignItems: 'center', flexWrap: 'wrap' }}>
            {currentUser?.isAdmin && (
              <>
                <button
                  onClick={() => setDeptModalOpen(true)}
                  className="btn-manage-depts"
                >
                  Manage Departments
                </button>

                <button
                  onClick={openAdd}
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
                  <LuPlus /> Add Member
                </button>
              </>
            )}

            <div className="view-toggle">
              <button
                className={`view-toggle-btn ${view === 'grid' ? 'active' : ''}`}
                onClick={() => setView('grid')}
              >
                Grid
              </button>
              <button
                className={`view-toggle-btn ${view === 'org' ? 'active' : ''}`}
                onClick={() => setView('org')}
              >
                Org Chart
              </button>
              {currentUser?.isAdmin && (
                <button
                  className={`view-toggle-btn ${view === 'list' ? 'active' : ''}`}
                  onClick={() => setView('list')}
                >
                  DB List
                </button>
              )}
            </div>
          </div>

          {view !== 'org' && (
            <div className="search-input">
              <LuSearch />
              <input
                type="text"
                placeholder="Search members..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          )}
        </div>
      </div>

      {view === 'org' ? (
        <OrgChart
          members={members}
          currentUser={currentUser}
          onOpenProfile={(m) => navigate(`/app/profile/${m.id}`, { state: { from: { label: 'Team Directory', path: '/app/team' } } })}
          onReassign={currentUser?.isAdmin ? handleReassignManager : undefined}
        />
      ) : sortedFiltered.length === 0 ? (
        <div style={{ padding: '48px 24px', textAlign: 'center', background: 'var(--bg-secondary)', borderRadius: '12px', border: '1px solid var(--border-subtle)', margin: '24px 0' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px', letterSpacing: '-0.01em' }}>No team members found</h3>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0 }}>
            No members match your selected department, branch, city, or search query.
          </p>
        </div>
      ) : view === 'list' && currentUser?.isAdmin ? (
        <div className="glass-panel" style={{ padding: '0', overflowX: 'auto', borderRadius: '12px', border: '1px solid var(--border-subtle)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '1080px', tableLayout: 'fixed' }}>
            <thead>
              <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.78rem', letterSpacing: '0.5px' }}>
                <th style={{ padding: '14px 16px', fontWeight: 600, width: '70px' }}>Avatar</th>
                <th style={{ padding: '14px 16px', fontWeight: 600, width: '15%' }}>Name</th>
                <th style={{ padding: '14px 16px', fontWeight: 600, width: '12%' }}>Department</th>
                <th style={{ padding: '14px 16px', fontWeight: 600, width: '10%' }}>Branch</th>
                <th style={{ padding: '14px 16px', fontWeight: 600, width: '9%' }}>City</th>
                <th style={{ padding: '14px 16px', fontWeight: 600, width: '17%' }}>Email</th>
                <th style={{ padding: '14px 16px', fontWeight: 600, width: '12%' }}>Number</th>
                <th style={{ padding: '14px 16px', fontWeight: 600, width: '10%' }}>Major</th>
                <th style={{ padding: '14px 16px', fontWeight: 600, width: '10%' }}>Dream Uni</th>
                <th style={{ padding: '14px 16px', fontWeight: 600, textAlign: 'right', width: '80px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sortedFiltered.map((member) => {
                return (
                  <tr
                    key={member.id}
                    style={{ borderBottom: '1px solid var(--border-subtle)', transition: 'background 0.15s ease', cursor: 'pointer' }}
                    onClick={() => navigate(`/app/profile/${member.id}`, { state: { from: { label: 'Team Directory', path: '/app/team' } } })}
                    onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(15, 23, 42, 0.03)'}
                    onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                  >
                    <td style={{ padding: '12px 8px 12px 16px' }}>
                      {member.avatar ? (
                        <img src={member.avatar} alt={member.name} style={{ width: '38px', height: '38px', borderRadius: '50%', objectFit: 'cover', display: 'block' }} />
                      ) : (
                        <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: 'var(--accent-start)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.85rem' }}>
                          {getInitials(member.name)}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '12px 16px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis' }}>{member.name}</div>
                      {member.role && <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{member.role}</div>}
                    </td>
                    <td style={{ padding: '12px 16px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <span style={{ fontSize: '0.82rem', fontWeight: 500, background: 'var(--bg-tertiary)', color: 'var(--text-primary)', padding: '4px 10px', borderRadius: '20px' }}>
                        {member.department || 'General'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {member.branch || '-'}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      {member.city || '-'}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {member.email || '-'}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                      {member.phone || '-'}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {member.major || member.faculty || '-'}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {member.dreamUniversity || '-'}
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      {(currentUser?.isAdmin || currentUser?.id === member.id) ? (
                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                          <button
                            onClick={() => openEdit(member)}
                            className="btn-icon"
                            title="Edit member"
                            style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', padding: '6px', borderRadius: '6px', cursor: 'pointer', color: 'var(--text-secondary)' }}
                          >
                            <LuPencil />
                          </button>
                          {currentUser?.isAdmin && (
                            <button
                              onClick={() => setDeleteConfirm(member)}
                              className="btn-icon delete"
                              title="Delete member"
                              style={{ background: '#fef2f2', border: '1px solid #fecaca', padding: '6px', borderRadius: '6px', cursor: 'pointer', color: '#ef4444' }}
                            >
                              <LuTrash2 />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>View Only</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="team-grid">
          {sortedFiltered.map((member, i) => (
            <TeamCard
              key={member.id}
              member={member}
              onEdit={(currentUser?.isAdmin || currentUser?.id === member.id) ? openEdit : undefined}
              onDelete={currentUser?.isAdmin ? setDeleteConfirm : undefined}
              onClick={(m) => navigate(`/app/profile/${m.id}`, { state: { from: { label: 'Team Directory', path: '/app/team' } } })}
              onDropMember={currentUser?.isAdmin ? handleReassignManager : undefined}
              style={{ animationDelay: `${i * 60}ms` }}
            />
          ))}
        </div>
      )}

      {/* Add / Edit Member Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => { setModalOpen(false); resetForm(); }}
        title={`${editingItem ? 'Edit' : 'Add'} Member`}
      >
        <div className="modal-body">
          <div className="form-row">
            <div className="form-group">
              <label>Name *</label>
              <input className="form-input" value={form.name || ''} onChange={(e) => handleChange('name', e.target.value)} placeholder="Full name" />
            </div>
            <div className="form-group">
              <label>Role *</label>
              <input className="form-input" value={form.role || ''} onChange={(e) => handleChange('role', e.target.value)} placeholder="e.g. Events Officer" />
            </div>
          </div>
          <div className="form-group" style={{ marginBottom: '16px' }}>
            <label>Department *</label>
            <select className="form-select" value={form.department || ''} onChange={(e) => handleChange('department', e.target.value)}>
              <option value="">Select department</option>
              {departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Email *</label>
              <input className="form-input" type="email" value={form.email || ''} onChange={(e) => handleChange('email', e.target.value)} placeholder="email@university.ac.uk" />
            </div>
            <div className="form-group">
              <label>Phone</label>
              <input className="form-input" value={form.phone || ''} onChange={(e) => handleChange('phone', e.target.value)} placeholder="+44 7700 ..." />
            </div>
          </div>
          <div className="form-group" style={{ marginBottom: '16px' }}>
            <label>Login Username</label>
            <input className="form-input" value={form.username || ''} onChange={(e) => handleChange('username', e.target.value)} placeholder="Login username" />
          </div>
          {/* Section: General Info */}
          <h4 style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '16px 0 12px', fontWeight: 700, letterSpacing: '0.5px' }}>General Information</h4>
          <div className="form-row">
            <div className="form-group">
              <label>Birth Date</label>
              <input className="form-input" type="date" value={form.birthDate || ''} onChange={(e) => handleChange('birthDate', e.target.value)} />
            </div>
            <div className="form-group">
              <label>Telegram Username</label>
              <input className="form-input" value={form.telegram || ''} onChange={(e) => handleChange('telegram', e.target.value)} placeholder="@username" />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>LinkedIn URL</label>
              <input className="form-input" value={form.linkedin || ''} onChange={(e) => handleChange('linkedin', e.target.value)} placeholder="https://linkedin.com/in/..." />
            </div>
            <div className="form-group">
              <label>Instagram URL</label>
              <input className="form-input" value={form.instagram || ''} onChange={(e) => handleChange('instagram', e.target.value)} placeholder="https://instagram.com/..." />
            </div>
          </div>
          <div className="form-group" style={{ marginBottom: '12px' }}>
            <label>Profile Picture URL</label>
            <input className="form-input" value={form.avatar || ''} onChange={(e) => handleChange('avatar', e.target.value)} placeholder="https://example.com/photo.jpg or data:image/..." />
          </div>

          {/* Section: Job Info */}
          <h4 style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '16px 0 12px', fontWeight: 700, letterSpacing: '0.5px' }}>Job & Assignment Details</h4>
          <div className="form-row">
            <div className="form-group">
              <label>City *</label>
              <select className="form-select" value={form.city || ''} onChange={(e) => handleChange('city', e.target.value)}>
                <option value="">Select City</option>
                {cities.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>Branch *</label>
              <select className="form-select" value={form.branch || ''} onChange={(e) => handleChange('branch', e.target.value)}>
                <option value="">Select Branch</option>
                {branches.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
          </div>

          {/* Section: Personal Info */}
          <h4 style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '16px 0 12px', fontWeight: 700, letterSpacing: '0.5px' }}>Academic & Personal Background</h4>
          <div className="form-row">
            <div className="form-group">
              <label>Current School</label>
              <input className="form-input" value={form.currentSchool || ''} onChange={(e) => handleChange('currentSchool', e.target.value)} placeholder="High school or college" />
            </div>
            <div className="form-group">
              <label>Dream University</label>
              <input className="form-input" value={form.dreamUniversity || ''} onChange={(e) => handleChange('dreamUniversity', e.target.value)} placeholder="Target higher education" />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Major / Field of Study</label>
              <input className="form-input" value={form.major || ''} onChange={(e) => handleChange('major', e.target.value)} placeholder="e.g. Economics" />
            </div>
            <div className="form-group">
              <label>Interests</label>
              <TagInput value={form.interests || []} onChange={(next) => handleChange('interests', next)} placeholder="e.g. Coding, Football" />
            </div>
          </div>
          <div className="form-group">
            <label>Skills</label>
            <TagInput value={form.skills || []} onChange={(next) => handleChange('skills', next)} placeholder="Leadership, Design, ..." />
          </div>
          <div className="form-group" style={{ marginBottom: '16px' }}>
            <label>Faculty</label>
            <input className="form-input" value={form.faculty || ''} onChange={(e) => handleChange('faculty', e.target.value)} placeholder="e.g. Computer Science" />
          </div>
          <div className="form-group">
            <label>Reports To (Member ID)</label>
            <select className="form-select" value={form.reportsTo || ''} onChange={(e) => handleChange('reportsTo', e.target.value)}>
              <option value="">None (Top level)</option>
              {members.filter((m) => m.id !== form.id && !reportsToDescendants.has(m.id)).map((m) => <option key={m.id} value={m.id}>{m.name} ({m.role})</option>)}
            </select>
          </div>
          {formError && (
            <p style={{ color: '#ef4444', fontSize: '0.82rem', fontWeight: 600, margin: '0 0 10px', textAlign: 'right' }}>{formError}</p>
          )}
          <div className="form-actions">
            <button className="btn-secondary" onClick={() => { setModalOpen(false); resetForm(); }}>Cancel</button>
            <button className="btn-primary" onClick={handleSave}>
              {editingItem ? 'Save Changes' : 'Add Member'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deleteConfirm}
        onClose={() => setDeleteConfirm(null)}
        title="Confirm Delete"
      >
        <div className="confirm-dialog">
          <div className="confirm-dialog-icon"><LuTriangleAlert /></div>
          <h3>Are you sure?</h3>
          <p>
            This will permanently delete <strong>{deleteConfirm?.name || 'this member'}</strong>.
            This action cannot be undone.
          </p>
          <div className="form-actions" style={{ justifyContent: 'center' }}>
            <button className="btn-secondary" onClick={() => setDeleteConfirm(null)}>Cancel</button>
            <button className="btn-danger" onClick={handleDelete}>Delete</button>
          </div>
        </div>
      </Modal>

      {/* Manage Departments Modal */}
      <Modal
        isOpen={deptModalOpen}
        onClose={() => { setDeptModalOpen(false); setEditingDept(null); setDeptNameForm(''); }}
        title="Manage Departments"
      >
        <div className="modal-body" style={{ minWidth: '320px' }}>
          <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
            <input
              className="form-input"
              value={deptNameForm}
              onChange={(e) => setDeptNameForm(e.target.value)}
              placeholder={editingDept ? "Update name" : "New department name"}
              style={{ margin: 0 }}
            />
            <button
              onClick={handleSaveDept}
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
              {editingDept ? 'Update' : 'Add'}
            </button>
            {editingDept && (
              <button
                onClick={() => { setEditingDept(null); setDeptNameForm(''); }}
                style={{
                  background: 'var(--bg-tertiary)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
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
            {departments.map((d) => (
              <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', border: '1px solid var(--border-subtle)', borderRadius: '6px', background: 'var(--bg-secondary)' }}>
                <span style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text-primary)' }}>{d.name}</span>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    onClick={() => handleEditDept(d)}
                    style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '4px', padding: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', color: 'var(--text-secondary)' }}
                    title="Edit"
                  >
                    <LuPencil style={{ fontSize: '0.72rem' }} />
                  </button>
                  <button
                    onClick={() => handleDeleteDept(d.id)}
                    style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '4px', padding: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', color: 'var(--text-secondary)' }}
                    title="Delete"
                  >
                    <LuTrash2 style={{ fontSize: '0.72rem' }} />
                  </button>
                </div>
              </div>
            ))}
            {departments.length === 0 && (
              <p style={{ fontSize: '0.8rem', color: '#94a3b8', textAlign: 'center', padding: '12px' }}>No departments found.</p>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
