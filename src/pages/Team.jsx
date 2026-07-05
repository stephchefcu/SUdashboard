import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuSearch, LuPlus, LuTriangleAlert, LuPencil, LuTrash2 } from 'react-icons/lu';
import TeamCard from '../components/TeamCard';
import Modal from '../components/Modal';
import { useData } from '../context/DataContext';
import { getInitials, generateId } from '../utils/helpers';

export default function Team() {
  const {
    members,
    saveMember: saveMemberCtx,
    deleteMember: delMemberCtx,
    batchUpdateMembers,
    departments = [],
    saveDepartment,
    deleteDepartment,
    seedDatabase,
    currentUser
  } = useData();

  const [activeDept, setActiveDept] = useState('All');
  const [search, setSearch] = useState('');
  const [view, setView] = useState('list'); // 'list' | 'grid' | 'org'
  const navigate = useNavigate();

  // Root nodes for org tree: level 0, or nodes that report to an invalid parent
  const rootNodes = useMemo(() => {
    return members.filter(m => m.level === 0 || !m.reportsTo || !members.some(parent => parent.id === m.reportsTo));
  }, [members]);

  const renderTree = (node, level = 0) => {
    const children = members.filter(m => m.reportsTo === node.id && m.level > level);
    
    return (
      <div 
        key={node.id} 
        style={{ 
          display: 'flex', 
          flexDirection: 'column', 
          alignItems: 'center', 
          position: 'relative',
          flexGrow: 1
        }}
      >
        {/* Top vertical connector line to parent */}
        {level > 0 && (
          <div style={{
            position: 'absolute',
            top: 0,
            width: '2px',
            height: '24px',
            background: 'var(--border-subtle)'
          }} />
        )}

        {/* Team Member Card */}
        <div 
          style={{ position: 'relative', zIndex: 10 }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const draggedId = e.dataTransfer.getData('text/plain');
            if (draggedId && draggedId !== node.id) {
              handleDropMemberOnMember(draggedId, node.id);
            }
          }}
        >
          <TeamCard
            member={node}
            onEdit={currentUser?.isAdmin ? openEdit : undefined}
            onDelete={currentUser?.isAdmin ? setDeleteConfirm : undefined}
            onClick={(m) => navigate(`/app/team/${m.id}`)}
          />
        </div>

        {/* Bottom vertical connector to children */}
        {children.length > 0 && (
          <div style={{
            width: '2px',
            height: '24px',
            background: 'var(--border-subtle)'
          }} />
        )}

        {/* Children Nodes Container */}
        {children.length > 0 && (
          <div style={{ 
            display: 'flex', 
            justifyContent: 'center', 
            gap: '24px',
            position: 'relative',
            paddingTop: '24px'
          }}>
            {children.map((child, index) => {
              // Sibling horizontal line connecting them
              return (
                <div key={child.id} style={{ display: 'flex', position: 'relative' }}>
                  {children.length > 1 && (
                    <div style={{
                      position: 'absolute',
                      top: '-24px',
                      left: index === 0 ? '50%' : '0',
                      right: index === children.length - 1 ? '50%' : '0',
                      height: '2px',
                      background: 'var(--border-subtle)'
                    }} />
                  )}
                  {renderTree(child, level + 1)}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // Member Modals & Form State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [form, setForm] = useState({});

  // Departments Modal & Form State
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState(null);
  const [deptNameForm, setDeptNameForm] = useState('');

  const resetForm = () => setForm({});

  // MEMBER HANDLERS
  const openAdd = () => {
    setEditingItem(null);
    resetForm();
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setEditingItem(item);
    setForm({
      ...item,
      skills: Array.isArray(item.skills) ? item.skills.join(', ') : item.skills || '',
      linkedin: item.socialLinks?.linkedin || '',
      instagram: item.socialLinks?.instagram || ''
    });
    setModalOpen(true);
  };

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = () => {
    const emailPrefix = form.email ? form.email.split('@')[0].trim().toLowerCase() : '';
    const cleanName = (form.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const generatedUsername = emailPrefix || cleanName || 'member';

    const member = {
      ...form,
      id: editingItem ? editingItem.id : generateId('member'),
      username: (form.username || '').trim() || generatedUsername,
      skills: typeof form.skills === 'string'
        ? form.skills.split(',').map((s) => s.trim()).filter(Boolean)
        : form.skills || [],
      level: parseInt(form.level) ?? 3,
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

  const handleDropMemberOnMember = (draggedId, targetId) => {
    const dragged = members.find((m) => m.id === draggedId);
    const target = members.find((m) => m.id === targetId);
    if (dragged && target && dragged.id !== target.id) {
      const updated = {
        ...dragged,
        reportsTo: target.id,
        level: Math.min(target.level + 1, 3)
      };
      saveMemberCtx(updated);
    }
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
    return ['All', ...Array.from(new Set(list))];
  }, [departments]);

  const filtered = useMemo(() => {
    return members.filter((m) => {
      const matchesDept = activeDept === 'All' || m.department === activeDept;
      const matchesSearch =
        (m.name || '').toLowerCase().includes(search.toLowerCase()) ||
        (m.role || '').toLowerCase().includes(search.toLowerCase());
      return matchesDept && matchesSearch;
    });
  }, [members, activeDept, search]);





  const sortedFiltered = useMemo(() => {
    return [...filtered].sort((a, b) => {
      const numA = parseInt((a.id || '').replace(/\D/g, ''), 10);
      const numB = parseInt((b.id || '').replace(/\D/g, ''), 10);
      if (!isNaN(numA) && !isNaN(numB) && numA !== numB) {
        return numA - numB;
      }
      return (a.level || 0) - (b.level || 0);
    });
  }, [filtered]);

  return (
    <div>
      <div className="page-header">
        <h1>Team & Organization</h1>
        <p>Meet the Student Union Team and explore the organizational structure.</p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)', marginBottom: 'var(--space-lg)' }}>
        <div className="team-filters" style={{ margin: 0 }}>
          {deptFilters.map((dept) => (
            <button
              key={dept}
              className={`filter-btn ${activeDept === dept ? 'active' : ''}`}
              onClick={() => setActiveDept(dept)}
            >
              {dept}
            </button>
          ))}
        </div>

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
                className={`view-toggle-btn ${view === 'list' ? 'active' : ''}`}
                onClick={() => setView('list')}
              >
                DB List
              </button>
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
            </div>
          </div>

          <div className="search-input">
            <LuSearch />
            <input
              type="text"
              placeholder="Search members..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {members.length === 0 ? (
        <div className="empty-state" style={{ padding: 'var(--space-2xl) var(--space-md)', textAlign: 'center', background: 'var(--bg-secondary)', borderRadius: '12px', border: '1px solid var(--border-subtle)', maxWidth: '500px', margin: '40px auto' }}>
          <div style={{ fontSize: '2.5rem', marginBottom: '16px', color: 'var(--text-muted)' }}>👥</div>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 650, color: 'var(--text-primary)', marginBottom: '8px' }}>Your Student Union Team is empty</h3>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginBottom: '20px', lineHeight: 1.5 }}>
            Seed the default team members (President, VPs, Department Heads, and Coordinators) to test the organizational tree structure.
          </p>
          {currentUser?.isAdmin && (
            <button
              className="btn-primary"
              onClick={async () => {
                try {
                  await seedDatabase();
                } catch (err) {
                  console.error(err);
                }
              }}
              style={{ padding: '10px 24px', fontSize: '0.85rem' }}
            >
              Seed Default Team
            </button>
          )}
        </div>
      ) : view === 'list' ? (
        <div className="glass-panel" style={{ padding: '0', overflowX: 'auto', borderRadius: '12px', border: '1px solid var(--border-subtle)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '700px' }}>
            <thead>
              <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                <th style={{ padding: '14px 16px', fontWeight: 600 }}>DB ID</th>
                <th style={{ padding: '14px 16px', fontWeight: 600 }}>Member & Role</th>
                <th style={{ padding: '14px 16px', fontWeight: 600 }}>Department</th>
                <th style={{ padding: '14px 16px', fontWeight: 600 }}>Email</th>
                <th style={{ padding: '14px 16px', fontWeight: 600 }}>Level</th>
                <th style={{ padding: '14px 16px', fontWeight: 600, textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sortedFiltered.map((member) => {
                const parent = members.find(m => m.id === member.reportsTo);
                return (
                  <tr 
                    key={member.id} 
                    style={{ borderBottom: '1px solid var(--border-subtle)', transition: 'background 0.15s ease', cursor: 'pointer' }}
                    onClick={() => navigate(`/app/team/${member.id}`)}
                    onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(15, 23, 42, 0.03)'}
                    onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                  >
                    <td style={{ padding: '14px 16px' }}>
                      <span style={{ fontFamily: 'monospace', fontSize: '0.8rem', background: 'var(--bg-secondary)', padding: '4px 8px', borderRadius: '4px', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                        {member.id}
                      </span>
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'var(--accent-start)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.85rem', flexShrink: 0 }}>
                          {getInitials(member.name)}
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.9rem' }}>{member.name}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{member.role}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      <span style={{ fontSize: '0.82rem', fontWeight: 500, background: 'var(--bg-tertiary)', color: 'var(--text-primary)', padding: '4px 10px', borderRadius: '20px' }}>
                        {member.department || 'General'}
                      </span>
                    </td>
                    <td style={{ padding: '14px 16px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      {member.email || '-'}
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>Level {member.level !== undefined ? member.level : '-'}</div>
                      {parent && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Reports to {parent.name.split(' ')[0]}</div>}
                    </td>
                    <td style={{ padding: '14px 16px', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      {currentUser?.isAdmin ? (
                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                          <button
                            onClick={() => openEdit(member)}
                            className="btn-icon"
                            title="Edit member"
                            style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', padding: '6px', borderRadius: '6px', cursor: 'pointer', color: 'var(--text-secondary)' }}
                          >
                            <LuPencil />
                          </button>
                          <button
                            onClick={() => setDeleteConfirm(member)}
                            className="btn-icon delete"
                            title="Delete member"
                            style={{ background: '#fef2f2', border: '1px solid #fecaca', padding: '6px', borderRadius: '6px', cursor: 'pointer', color: '#ef4444' }}
                          >
                            <LuTrash2 />
                          </button>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {sortedFiltered.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No team members found matching your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : view === 'grid' ? (
        <div className="team-grid">
          {sortedFiltered.map((member, i) => (
            <TeamCard
              key={member.id}
              member={member}
              onEdit={currentUser?.isAdmin ? openEdit : undefined}
              onDelete={currentUser?.isAdmin ? setDeleteConfirm : undefined}
              onClick={(m) => navigate(`/app/team/${m.id}`)}
              onDropMember={currentUser?.isAdmin ? handleDropMemberOnMember : undefined}
              style={{ animationDelay: `${i * 60}ms` }}
            />
          ))}
          {filtered.length === 0 && (
            <div className="empty-state">
              <h3>No members found</h3>
              <p>Try adjusting your filters or search query.</p>
            </div>
          )}
        </div>
      ) : (
        <div className="org-chart" style={{ overflowX: 'auto', padding: '24px 0', width: '100%' }}>
          <div style={{ display: 'inline-flex', minWidth: '100%', justifyContent: 'center', paddingBottom: '32px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '48px' }}>
                {rootNodes.map(root => renderTree(root, 0))}
              </div>
              {rootNodes.length === 0 && (
                <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                  No top-level organization nodes found. Ensure at least one member is level 0 (President) or has reportsTo set to None.
                </div>
              )}
            </div>
          </div>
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
              <label>Name</label>
              <input className="form-input" value={form.name || ''} onChange={(e) => handleChange('name', e.target.value)} placeholder="Full name" />
            </div>
            <div className="form-group">
              <label>Role</label>
              <input className="form-input" value={form.role || ''} onChange={(e) => handleChange('role', e.target.value)} placeholder="e.g. Events Officer" />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Department</label>
              <select className="form-select" value={form.department || ''} onChange={(e) => handleChange('department', e.target.value)}>
                <option value="">Select department</option>
                {departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>Level</label>
              <select className="form-select" value={form.level ?? ''} onChange={(e) => handleChange('level', e.target.value)}>
                <option value="0">0 — President</option>
                <option value="1">1 — Vice President</option>
                <option value="2">2 — Department Head</option>
                <option value="3">3 — Member</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Email</label>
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '8px 0 16px' }}>
            <input
              type="checkbox"
              id="isAdmin"
              checked={form.isAdmin || false}
              onChange={(e) => handleChange('isAdmin', e.target.checked)}
              style={{
                width: '18px',
                height: '18px',
                cursor: 'pointer',
                accentColor: '#9c1b2f'
              }}
            />
            <label htmlFor="isAdmin" style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}>
              Assign Administrator Privileges (Allows Admin Portal login)
            </label>
          </div>
          {/* Section: General Info */}
          <h4 style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '16px 0 12px', fontWeight: 700, letterSpacing: '0.5px' }}>General Information</h4>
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

          {/* Section: Job Info */}
          <h4 style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '16px 0 12px', fontWeight: 700, letterSpacing: '0.5px' }}>Job & Assignment Details</h4>
          <div className="form-row">
            <div className="form-group">
              <label>City</label>
              <input className="form-input" value={form.city || ''} onChange={(e) => handleChange('city', e.target.value)} placeholder="e.g. Tashkent" />
            </div>
            <div className="form-group">
              <label>Branch</label>
              <input className="form-input" value={form.branch || ''} onChange={(e) => handleChange('branch', e.target.value)} placeholder="e.g. Main Campus" />
            </div>
          </div>

          {/* Section: Personal Info */}
          <h4 style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '16px 0 12px', fontWeight: 700, letterSpacing: '0.5px' }}>Academic & Personal Background</h4>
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
              <label>Interests (comma-separated)</label>
              <input className="form-input" value={form.interests || ''} onChange={(e) => handleChange('interests', e.target.value)} placeholder="e.g. Coding, Football" />
            </div>
          </div>
          <div className="form-group">
            <label>Skills (comma-separated)</label>
            <input className="form-input" value={form.skills || ''} onChange={(e) => handleChange('skills', e.target.value)} placeholder="Leadership, Design, ..." />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Year</label>
              <select className="form-select" value={form.year || ''} onChange={(e) => handleChange('year', e.target.value)}>
                <option value="">Select year</option>
                <option value="1st Year">1st Year</option>
                <option value="2nd Year">2nd Year</option>
                <option value="3rd Year">3rd Year</option>
                <option value="4th Year">4th Year</option>
              </select>
            </div>
            <div className="form-group">
              <label>Faculty</label>
              <input className="form-input" value={form.faculty || ''} onChange={(e) => handleChange('faculty', e.target.value)} placeholder="e.g. Computer Science" />
            </div>
          </div>
          <div className="form-group">
            <label>Reports To (Member ID)</label>
            <select className="form-select" value={form.reportsTo || ''} onChange={(e) => handleChange('reportsTo', e.target.value)}>
              <option value="">None (Top level)</option>
              {members.filter((m) => m.id !== form.id).map((m) => <option key={m.id} value={m.id}>{m.name} ({m.role})</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>Bio</label>
            <textarea className="form-textarea" value={form.bio || ''} onChange={(e) => handleChange('bio', e.target.value)} placeholder="Brief description..." />
          </div>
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
                  background: '#f1f5f9',
                  color: '#0f172a',
                  border: '1px solid #cbd5e1',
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
              <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: '6px', background: '#f8fafc' }}>
                <span style={{ fontSize: '0.9rem', fontWeight: 500, color: '#0f172a' }}>{d.name}</span>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    onClick={() => handleEditDept(d)}
                    style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', color: '#64748b' }}
                    title="Edit"
                  >
                    <LuPencil style={{ fontSize: '0.72rem' }} />
                  </button>
                  <button
                    onClick={() => handleDeleteDept(d.id)}
                    style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', color: '#64748b' }}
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
