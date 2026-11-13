import { useState, useMemo, useEffect } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { LuPlus, LuTriangleAlert, LuPencil, LuTrash2, LuCake } from 'react-icons/lu';
import TeamCard from '../components/TeamCard';
import OrgChart from '../components/OrgChart';
import Modal from '../components/Modal';
import MemberTable from '../components/MemberTable';
import MemberFormModal from '../components/MemberFormModal';
import { useData } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { generateId, getMissingFields, isValidEmail, settingsOptions } from '../utils/helpers';
import { canReassign } from '../utils/orgChart';
import PageHeader from '../components/PageHeader';
import BirthdaysByMonth from '../components/BirthdaysByMonth';
import DataHealth from '../components/DataHealth';
import { useRememberedView } from '../hooks/useRememberedView';
import { Toolbar, Segmented, FilterSelect, SearchBox, PastLink, BackToList } from '../components/ui';

export default function Team() {
  const {
    members,
    saveMember: saveMemberCtx,
    deleteMember: delMemberCtx,
    archiveMember: archiveMemberCtx,
    restoreMember: restoreMemberCtx,
    promoteToAdmin: promoteToAdminCtx,
    isOwner,
    batchUpdateMembers,
    departments = [],
    saveDepartment,
    deleteDepartment,
    settings = {},
    currentUser
  } = useData();
  const { confirm } = useNotify();

  // Former members are kept (not deleted) with status 'archived' so their profile
  // history is preserved. They're split out here: active members drive the grid,
  // org chart and pickers, while archived members populate the "Archive" view.
  const activeMembers = useMemo(
    () => (Array.isArray(members) ? members : []).filter((m) => (m?.status || '').toLowerCase() !== 'archived'),
    [members]
  );
  const archivedMembers = useMemo(
    () => (Array.isArray(members) ? members : []).filter((m) => (m?.status || '').toLowerCase() === 'archived'),
    [members]
  );

  const cities = useMemo(() => settingsOptions(settings, 'cities', members.map((m) => m && m.city)), [settings, members]);
  const branches = useMemo(() => settingsOptions(settings, 'branches', members.map((m) => m && m.branch)), [settings, members]);

  const [activeDept, setActiveDept] = useRememberedView('team:dept', 'All');
  const [selectedBranch, setSelectedBranch] = useRememberedView('team:branch', 'All');
  const [selectedCity, setSelectedCity] = useRememberedView('team:city', 'All');
  const [search, setSearch] = useState('');
  const [view, setView] = useRememberedView('team:view', 'grid', ['grid', 'org', 'list', 'birthdays']); // archive isn't remembered
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  useEffect(() => {
    if (!currentUser?.isAdmin && view === 'list') {
      setView('grid');
    }
  }, [currentUser, view, setView]);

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
      // isAdmin is NOT derived from role here. It mirrors the `admin` claim and
      // only promoteToAdmin may set it: a doc-only flip granted nothing, yet hid
      // the promote button, stranding the member as a fake admin. `...form`
      // carries the stored value through unchanged.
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
    // reportsTo is admin-managed (it routes proposal approvals; the rules reject
    // a non-admin write that touches it) — a member self-editing via this form
    // must leave the stored value exactly as-is, including its absence.
    if (!currentUser?.isAdmin) {
      delete member.reportsTo;
      if (editingItem && Object.prototype.hasOwnProperty.call(editingItem, 'reportsTo')) {
        member.reportsTo = editingItem.reportsTo;
      }
    }
    // base = the copy the form opened with: a Telegram link or archive made
    // while the form was open is kept, not overwritten.
    saveMemberCtx(member, editingItem ? { base: editingItem } : undefined);
    setModalOpen(false);
    resetForm();
  };

  // These now go through Cloud Functions (revoke-then-delete / revoke-then-
  // archive), so they take a round-trip. Await them and keep a busy flag: the
  // dialog must not close before the delete lands, and a double-click must not
  // fire the callable twice.
  const [memberBusy, setMemberBusy] = useState(false);

  const handleDelete = async () => {
    if (!deleteConfirm || memberBusy) return;
    setMemberBusy(true);
    try {
      await delMemberCtx(deleteConfirm);
      setDeleteConfirm(null);
    } finally {
      setMemberBusy(false);
    }
  };

  // Archiving moves a member into the "former members" directory without
  // deleting their record (reversible). In cloud mode this goes through the
  // admin-only archiveMember Cloud Function, which ALSO revokes the member's
  // access (claims + Auth account) — a former member can no longer log in.
  const handleArchiveMember = async (m) => {
    if (memberBusy) return;
    setMemberBusy(true);
    try { await archiveMemberCtx(m); } finally { setMemberBusy(false); }
  };
  const handleRestoreMember = async (m) => {
    if (memberBusy) return;
    setMemberBusy(true);
    try { await restoreMemberCtx(m); } finally { setMemberBusy(false); }
  };

  // Promoting grants the `admin` claim — full access to every member's PII, the
  // approval queue and the audit log — so confirm first. Owner only (the button
  // is hidden for other admins; the function refuses them anyway); removing is
  // in Settings → Admins.
  const handlePromoteMember = async (m) => {
    if (memberBusy) return;
    const ok = await confirm({
      title: 'Promote to administrator?',
      message: `${m.name || 'This member'} will be able to approve and remove members, read every profile, and manage all projects and events. Only you can remove it again, in Settings → Admins.`,
      confirmText: 'Promote',
    });
    if (!ok) return;
    setMemberBusy(true);
    try { await promoteToAdminCtx(m); } finally { setMemberBusy(false); }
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

  const departmentNames = useMemo(
    () => Array.from(new Set((Array.isArray(departments) ? departments : []).map((d) => d?.name).filter(Boolean))),
    [departments]
  );
  const filtersOn = selectedBranch !== 'All' || selectedCity !== 'All' || activeDept !== 'All' || !!search;
  const clearFilters = () => { setSelectedBranch('All'); setSelectedCity('All'); setActiveDept('All'); setSearch(''); };

  const filtered = useMemo(() => {
    const base = view === 'archive' ? archivedMembers : activeMembers;
    return base.filter((m) => {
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
  }, [view, activeMembers, archivedMembers, activeDept, selectedBranch, selectedCity, search, currentUser]);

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
      <PageHeader
        title="Team"
        subtitle="Everyone on the SU team — browse by department, campus or city."
        actions={currentUser?.isAdmin && (
          <>
            <button onClick={() => setDeptModalOpen(true)} className="btn-manage-depts">Manage Departments</button>
            <button onClick={openAdd} className="btn-primary"><LuPlus /> Add Member</button>
          </>
        )}
      />

      {currentUser?.isAdmin && (
        <div style={{ marginBottom: 'var(--space-lg)' }}>
          <DataHealth onEdit={openEdit} forceOpen={searchParams.get('health') === '1'} />
        </div>
      )}

      {/* Views of the team (former members are behind the link under the list). */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: 'var(--space-md)' }}>
        {view === 'archive' ? (
          <BackToList onClick={() => setView('grid')}>Back to the team</BackToList>
        ) : (
          <Segmented label="Team view" value={view} onChange={setView} options={[
            { value: 'grid', label: 'Grid' },
            { value: 'org', label: 'Org chart' },
            ...(currentUser?.isAdmin ? [{ value: 'list', label: 'List' }] : []),
            { value: 'birthdays', label: 'Birthdays', icon: LuCake },
          ]} />
        )}
        {/* A real department is selected: link to its own page. */}
        {view !== 'org' && activeDept !== 'All' && (
          <Link to={`/app/departments/${encodeURIComponent(activeDept === 'My Department' ? currentUser?.department || '' : activeDept)}`} className="ui-link" style={{ fontSize: '0.85rem', textDecoration: 'none' }}>
            {activeDept === 'My Department' ? 'My department' : activeDept} page →
          </Link>
        )}
      </div>

      {view !== 'org' && (
        <Toolbar search={<SearchBox value={search} onChange={setSearch} placeholder="Search members…" />}>
          {view !== 'archive' && currentUser?.department && (
            <Segmented label="Whose team" value={activeDept === 'My Department' ? 'mine' : 'all'} onChange={(v) => setActiveDept(v === 'mine' ? 'My Department' : 'All')}
              options={[{ value: 'all', label: 'All members' }, { value: 'mine', label: 'My department' }]} />
          )}
          <FilterSelect label="Department" value={activeDept === 'My Department' ? 'All' : activeDept} onChange={setActiveDept} allLabel="All departments" options={departmentNames} />
          {branches.length > 1 && <FilterSelect label="Branch" value={selectedBranch} onChange={setSelectedBranch} allLabel="All branches" options={branches} />}
          {cities.length > 1 && <FilterSelect label="City" value={selectedCity} onChange={setSelectedCity} allLabel="All cities" options={cities} />}
          {filtersOn && <button type="button" className="ui-link" onClick={clearFilters}>Clear filters</button>}
        </Toolbar>
      )}

      {view === 'birthdays' ? (
        <BirthdaysByMonth members={sortedFiltered} />
      ) : view === 'org' ? (
        <OrgChart
          members={activeMembers}
          currentUser={currentUser}
          onOpenProfile={(m) => navigate(`/app/profile/${m.id}`, { state: { from: { label: 'Team Directory', path: '/app/team' } } })}
          onReassign={currentUser?.isAdmin ? handleReassignManager : undefined}
        />
      ) : sortedFiltered.length === 0 ? (
        <div className="empty-state">
          <h3>{view === 'archive' ? 'No former members' : 'No members match'}</h3>
          <p>{view === 'archive' ? 'Archived members show up here.' : 'Try another department, branch, city or search.'}</p>
        </div>
      ) : view === 'list' && currentUser?.isAdmin ? (
        <MemberTable
          members={sortedFiltered}
          currentUser={currentUser}
          onRowClick={(m) => navigate(`/app/profile/${m.id}`, { state: { from: { label: 'Team Directory', path: '/app/team' } } })}
          onEdit={openEdit}
          onArchive={handleArchiveMember}
          onPromote={isOwner ? handlePromoteMember : undefined}
          onDelete={setDeleteConfirm}
        />
      ) : (
        <div className="team-grid">
          {sortedFiltered.map((member, i) => {
            const isArchiveView = view === 'archive';
            return (
              <TeamCard
                key={member.id}
                member={member}
                onEdit={!isArchiveView && (currentUser?.isAdmin || currentUser?.id === member.id) ? openEdit : undefined}
                onArchive={!isArchiveView && currentUser?.isAdmin ? handleArchiveMember : undefined}
                onRestore={isArchiveView && currentUser?.isAdmin ? handleRestoreMember : undefined}
                onDelete={currentUser?.isAdmin ? setDeleteConfirm : undefined}
                onClick={(m) => navigate(`/app/profile/${m.id}`, { state: { from: { label: 'Team Directory', path: '/app/team' } } })}
                onDropMember={!isArchiveView && currentUser?.isAdmin ? handleReassignManager : undefined}
                style={{ animationDelay: `${i * 60}ms` }}
              />
            );
          })}
        </div>
      )}

      {view !== 'archive' && view !== 'org' && (
        <PastLink onClick={() => setView('archive')} count={archivedMembers.length}>See former members</PastLink>
      )}

      {/* Add / Edit Member Modal */}
      <MemberFormModal
        isOpen={modalOpen}
        onClose={() => { setModalOpen(false); resetForm(); }}
        editingItem={editingItem}
        form={form}
        onChange={handleChange}
        onSave={handleSave}
        formError={formError}
        departments={departments}
        cities={cities}
        branches={branches}
        members={activeMembers}
        reportsToDescendants={reportsToDescendants}
      />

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
            This permanently deletes <strong>{deleteConfirm?.name || 'this member'}</strong>, revokes
            their access and removes their sign-in account. This cannot be undone.
          </p>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            To offboard someone reversibly — keeping their record in the former-members
            archive — use <strong>Archive</strong> instead.
          </p>
          <div className="form-actions" style={{ justifyContent: 'center' }}>
            <button className="btn-secondary" onClick={() => setDeleteConfirm(null)} disabled={memberBusy}>Cancel</button>
            <button className="btn-danger" onClick={handleDelete} disabled={memberBusy}>
              {memberBusy ? 'Deleting…' : 'Delete'}
            </button>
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
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center', padding: '12px' }}>No departments found.</p>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
