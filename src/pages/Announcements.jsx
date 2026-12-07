import { useState, useMemo, useEffect, useRef } from 'react';
import { LuPin, LuPlus, LuPencil, LuTrash2, LuTriangleAlert, LuEye, LuCheck, LuX } from 'react-icons/lu';
import { useSearchParams } from 'react-router-dom';
import Modal from '../components/Modal';
import { useSession, usePeople, useWork, useActions, useHistory } from '../context/DataContext';
import { needsApproval } from '../utils/permissions';
import { generateId, isArchivedMember } from '../utils/helpers';
import PageHeader from '../components/PageHeader';
import { Badge, Field, FieldRow, PastLink, LoadingPast, Toolbar, Segmented, SearchBox } from '../components/ui';
import { useRememberedView } from '../hooks/useRememberedView';

// Admin-only "seen by X / Y" badge for an announcement. Subscribes to the
// announcement's `reads` subcollection.
// Former (archived) members are left out of both sides of the ratio, so a fully
// read announcement can actually reach "N / N".
function ReadReceipt({ announcementId, total, archivedIds }) {
  const { subscribeAnnouncementReads } = useActions();
  const [count, setCount] = useState(null);
  useEffect(() => {
    if (!subscribeAnnouncementReads) return undefined;
    const unsub = subscribeAnnouncementReads(announcementId, (uids) => setCount(uids.filter((u) => !archivedIds.has(u)).length));
    return () => unsub && unsub();
  }, [announcementId, subscribeAnnouncementReads, archivedIds]);
  if (count === null) return null;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }} title="Members who have opened this announcement">
      <LuEye style={{ fontSize: '0.85rem' }} /> Seen by {count}{total ? ` / ${total}` : ''}
    </span>
  );
}

export default function Announcements() {
  const { currentUser } = useSession();
  const { members = [], activeMembers = [], settings = {} } = usePeople();
  const { announcements } = useWork();
  const { saveAnnouncement: saveAnnouncementCtx, deleteAnnouncement: delAnnouncementCtx, markAnnouncementRead } = useActions();

  // ?open=<id> (the bot's "Open in dashboard") scrolls to that announcement and
  // highlights it for a moment.
  const [searchParams, setSearchParams] = useSearchParams();
  const openParam = searchParams.get('open');
  const [highlightId, setHighlightId] = useState(null);
  // Older announcements (past the recent window, not pinned) load on request:
  // "See older announcements", or a link to one of them.
  const [showOlder, setShowOlder] = useState(false);
  const linkedMissing = !!openParam && !(announcements || []).some((a) => a && String(a.id) === openParam);
  const historyReady = useHistory(showOlder || linkedMissing);
  useEffect(() => {
    if (!openParam || !(announcements || []).some((a) => a && String(a.id) === openParam)) return undefined;
    setHighlightId(openParam);
    setSearchParams({}, { replace: true });
    const raf = requestAnimationFrame(() => document.getElementById(`announcement-${openParam}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    const t = setTimeout(() => setHighlightId(null), 3000);
    return () => { cancelAnimationFrame(raf); clearTimeout(t); };
  }, [openParam, announcements, setSearchParams]);

  const isAdmin = !!currentUser?.isAdmin;
  // Members propose announcements unless approval is switched off (Settings → Approvals).
  const mustPropose = !isAdmin && needsApproval(settings, 'announcements');
  // Who may edit/delete a card: admins anything; a member only their own
  // proposal while it hasn't been published.
  const canManage = (a) => isAdmin || (!!a?.proposedBy && a.proposedBy === currentUser?.id && a?.status !== 'published');

  // Announcement Modal & Form State
  const [announcementModalOpen, setAnnouncementModalOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState(null);
  const [deleteAnnouncementConfirm, setDeleteAnnouncementConfirm] = useState(null);
  const [announcementForm, setAnnouncementForm] = useState({});
  const [authorSearch, setAuthorSearch] = useState('');

  // Authors filtered by the search box (name / role / department).
  const authorOptions = useMemo(() => {
    const list = activeMembers;
    const q = authorSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((m) => m && (
      (m.name || '').toLowerCase().includes(q) ||
      (m.role || '').toLowerCase().includes(q) ||
      (m.department || '').toLowerCase().includes(q)
    ));
  }, [activeMembers, authorSearch]);

  const archivedIds = useMemo(
    () => new Set(members.filter((m) => m && isArchivedMember(m)).map((m) => m.id)),
    [members]
  );

  // ANNOUNCEMENT CRUD HANDLERS
  const openAddAnnouncement = () => {
    setEditingAnnouncement(null);
    setAnnouncementForm({});
    setAuthorSearch('');
    setAnnouncementModalOpen(true);
  };

  const openEditAnnouncement = (ann) => {
    setEditingAnnouncement(ann);
    setAnnouncementForm({ ...ann });
    setAuthorSearch('');
    setAnnouncementModalOpen(true);
  };

  const handleAnnouncementFormChange = (field, val) => {
    setAnnouncementForm((prev) => ({ ...prev, [field]: val }));
  };

  const handleSaveAnnouncement = () => {
    const editing = editingAnnouncement;
    const base = {
      ...announcementForm,
      id: editing ? editing.id : generateId('announcement'),
      title: announcementForm.title || '',
      content: announcementForm.content || '',
      priority: announcementForm.priority || 'normal',
      date: (editing && editing.date) || new Date().toISOString().split('T')[0],
    };
    const announcement = isAdmin
      ? {
          ...base,
          author: announcementForm.author || (editing && editing.author) || currentUser?.id || 'admin',
          pinned: announcementForm.pinned === true || announcementForm.pinned === 'true',
          // Admin edits keep the existing status; a new admin post is published.
          status: editing ? (editing.status || 'published') : 'published',
          proposedBy: editing ? (editing.proposedBy || null) : null,
        }
      : {
          // Member post — a proposal, or published at once when announcement
          // approval is switched off. Always authored by and attributed to
          // self, never pinned (pinning stays an admin decision).
          ...base,
          author: currentUser?.id || null,
          pinned: false,
          status: editing ? (editing.status || 'proposed') : (mustPropose ? 'proposed' : 'published'),
          proposedBy: currentUser?.id || null,
        };
    // base = the copy the form opened with (see SaveOptions in DataContext).
    saveAnnouncementCtx(announcement, editing ? { base: editing } : undefined);
    setAnnouncementModalOpen(false);
    setAnnouncementForm({});
  };

  const handleApproveAnnouncement = (a) => saveAnnouncementCtx({ ...a, status: 'published' });
  const handleDenyAnnouncement = (a) => saveAnnouncementCtx({ ...a, status: 'denied' });

  const handleDeleteAnnouncement = () => {
    if (!deleteAnnouncementConfirm) return;
    delAnnouncementCtx(deleteAnnouncementConfirm);
    setDeleteAnnouncementConfirm(null);
  };

  // Published (and legacy status-less) announcements are visible to everyone;
  // a proposed/denied one is only visible to its proposer and to admins.
  const isVisible = (a) => {
    const status = a?.status;
    if (!status || status === 'published') return true;
    if (isAdmin) return true;
    return !!a?.proposedBy && a.proposedBy === currentUser?.id;
  };

  const sortedAnnouncements = useMemo(() => {
    const safeAnnouncements = Array.isArray(announcements) ? announcements : [];
    return [...safeAnnouncements].filter(Boolean).filter(isVisible).sort((a, b) => {
      if (a?.pinned !== b?.pinned) return b?.pinned ? 1 : -1;
      return new Date(b?.date || 0) - new Date(a?.date || 0);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [announcements, isAdmin, currentUser?.id]);

  // The list pages' usual toolbar: All | Mine, then search.
  const [scope, setScope] = useRememberedView('announcements:scope', 'all', ['all', 'mine']);
  const [search, setSearch] = useState('');
  const shownAnnouncements = useMemo(() => {
    const me = [currentUser?.id, currentUser?.uid].filter(Boolean);
    const q = search.trim().toLowerCase();
    return sortedAnnouncements.filter((a) => (scope !== 'mine' || me.includes(a.author) || me.includes(a.proposedBy))
      && (!q || `${a.title || ''} ${a.content || ''}`.toLowerCase().includes(q)));
  }, [sortedAnnouncements, scope, search, currentUser?.id, currentUser?.uid]);

  // Mark each shown announcement as read for the current member (once per id per
  // session), so admins can see who has opened it.
  const markedRef = useRef(new Set());
  useEffect(() => {
    const uid = currentUser?.id || currentUser?.uid;
    if (!uid || !markAnnouncementRead) return;
    sortedAnnouncements.forEach((a) => {
      if (a?.id && !markedRef.current.has(a.id)) {
        markedRef.current.add(a.id);
        markAnnouncementRead(a.id, uid);
      }
    });
  }, [sortedAnnouncements, currentUser, markAnnouncementRead]);

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const getAuthorName = (authorId) => {
    const member = members.find((m) => m.id === authorId);
    return member ? member.name : 'Student Union Team';
  };

  return (
    <div>
      <PageHeader
        title="Announcements"
        subtitle="Important updates and official notices from the Student Union Team."
        actions={currentUser && (
          <button onClick={openAddAnnouncement} className="btn-primary"><LuPlus /> {mustPropose ? 'Propose announcement' : 'Add announcement'}</button>
        )}
      />

      <Toolbar search={<SearchBox value={search} onChange={setSearch} placeholder="Search announcements…" />}>
        <Segmented label="Whose announcements" value={scope} onChange={setScope}
          options={[{ value: 'all', label: 'All announcements' }, { value: 'mine', label: 'My announcements' }]} />
      </Toolbar>

      <div className="announcements-list" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
        {shownAnnouncements.map((a) => (
          <div
            key={a.id}
            id={`announcement-${a.id}`}
            className={`announcement-card ${a.pinned ? 'pinned' : ''} ${a.priority === 'urgent' ? 'urgent' : ''}`}
            style={{ position: 'relative', ...(highlightId === String(a.id) ? { boxShadow: '0 0 0 3px var(--accent-start)', transition: 'box-shadow 0.3s' } : {}) }}
          >
            <div className="announcement-header" style={{ paddingRight: '60px' }}>
              <div className="announcement-title">
                {a.pinned && <LuPin style={{ fontSize: '0.85rem', color: 'var(--accent-text)' }} />}
                {a.title}
                {a.priority === 'urgent' && <Badge tone="danger">Urgent</Badge>}
                {a.status === 'proposed' && <Badge tone="warning">Pending approval</Badge>}
                {a.status === 'denied' && <Badge>Not approved</Badge>}
              </div>
              <span className="announcement-date" style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span>{formatDate(a.date)} · By {getAuthorName(a.author)}</span>
                {currentUser?.isAdmin && <ReadReceipt announcementId={a.id} total={activeMembers.length} archivedIds={archivedIds} />}
              </span>

              {(canManage(a) || (isAdmin && a.status === 'proposed')) && (
                <div className="card-actions" style={{ position: 'absolute', top: '16px', right: '16px', display: 'flex', gap: '4px', zIndex: 10 }}>
                  {isAdmin && a.status === 'proposed' && (
                    <>
                      <button
                        onClick={() => handleApproveAnnouncement(a)}
                        className="card-action-btn"
                        title="Approve & publish"
                        style={{ color: 'var(--color-done)' }}
                      >
                        <LuCheck style={{ fontSize: '0.85rem' }} />
                      </button>
                      <button
                        onClick={() => handleDenyAnnouncement(a)}
                        className="card-action-btn hover-danger"
                        title="Deny"
                      >
                        <LuX style={{ fontSize: '0.85rem' }} />
                      </button>
                    </>
                  )}
                  {canManage(a) && (
                    <>
                      <button
                        onClick={() => openEditAnnouncement(a)}
                        className="card-action-btn"
                        title="Edit"
                      >
                        <LuPencil style={{ fontSize: '0.8rem' }} />
                      </button>
                      <button
                        onClick={() => setDeleteAnnouncementConfirm(a)}
                        className="card-action-btn hover-danger"
                        title="Delete"
                      >
                        <LuTrash2 style={{ fontSize: '0.8rem' }} />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
            <p className="announcement-content">{a.content}</p>
          </div>
        ))}
        {shownAnnouncements.length === 0 && (
          <div className="empty-state">
            <h3>{search || scope === 'mine' ? 'No announcements match' : historyReady ? 'No announcements found' : 'No recent announcements'}</h3>
            <p>{search || scope === 'mine' ? 'Try another search, or switch to All announcements.' : 'Write an announcement to keep the SU team updated.'}</p>
          </div>
        )}
      </div>
      {!historyReady && (showOlder
        ? <LoadingPast>Loading older announcements…</LoadingPast>
        : <PastLink onClick={() => setShowOlder(true)}>See older announcements</PastLink>)}

      {/* Add / Edit Announcement Modal */}
      <Modal
        isOpen={announcementModalOpen}
        onClose={() => setAnnouncementModalOpen(false)}
        title={editingAnnouncement ? 'Edit announcement' : mustPropose ? 'Propose an announcement' : 'Add an announcement'}
        subtitle={mustPropose && !editingAnnouncement ? 'Sent to an admin for approval before it is published to the team.' : undefined}
      >
        <div className="ui-form">
          <Field label="Title" required>
            <input className="form-input" value={announcementForm.title || ''} onChange={(e) => handleAnnouncementFormChange('title', e.target.value)} placeholder="e.g. Office hours changed" autoFocus={!editingAnnouncement} />
          </Field>
          <Field label="Message">
            <textarea className="form-textarea" rows={5} value={announcementForm.content || ''} onChange={(e) => handleAnnouncementFormChange('content', e.target.value)} placeholder="What everyone needs to know" />
          </Field>
          <FieldRow min={160}>
            <Field label="Priority" hint="Urgent ones stand out in red.">
              <select className="form-select" value={announcementForm.priority || 'normal'} onChange={(e) => handleAnnouncementFormChange('priority', e.target.value)}>
                <option value="normal">Normal</option>
                <option value="urgent">Urgent</option>
              </select>
            </Field>
            {isAdmin && (
              <Field label="Pin to the top">
                <select className="form-select" value={announcementForm.pinned ? 'true' : 'false'} onChange={(e) => handleAnnouncementFormChange('pinned', e.target.value === 'true')}>
                  <option value="false">No</option>
                  <option value="true">Yes, pin it</option>
                </select>
              </Field>
            )}
          </FieldRow>
          {isAdmin && (
            <Field label="Posted as" hint={authorSearch && authorOptions.length === 0 ? `No members match “${authorSearch}”.` : 'Search to narrow the list.'}>
              <div className="ui-picker-tools">
                <input className="form-input" value={authorSearch} onChange={(e) => setAuthorSearch(e.target.value)} placeholder="Search by name, role or department" aria-label="Search authors" />
                <select className="form-select" style={{ flex: '1 1 200px', margin: 0 }} value={announcementForm.author || ''} onChange={(e) => handleAnnouncementFormChange('author', e.target.value)}>
                  <option value="">Choose who it's from</option>
                  {authorOptions.map((m) => <option key={m.id} value={m.id}>{m.name}{m.role ? ` — ${m.role}` : ''}</option>)}
                  {/* Keep an existing author shown when editing, even if they're
                      filtered out or have since been archived. */}
                  {announcementForm.author && !authorOptions.some((m) => m.id === announcementForm.author) && (
                    <option value={announcementForm.author}>{members.find((m) => m.id === announcementForm.author)?.name || 'Current author'}</option>
                  )}
                </select>
              </div>
            </Field>
          )}
          <div className="ui-form-actions">
            <button type="button" className="btn-secondary" onClick={() => setAnnouncementModalOpen(false)}>Cancel</button>
            <button type="button" className="btn-primary" onClick={handleSaveAnnouncement} disabled={!(announcementForm.title || '').trim()}>
              {editingAnnouncement ? 'Save changes' : (!mustPropose ? (isAdmin ? 'Add announcement' : 'Publish') : 'Submit proposal')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Announcement Confirmation Modal */}
      <Modal
        isOpen={!!deleteAnnouncementConfirm}
        onClose={() => setDeleteAnnouncementConfirm(null)}
        title="Delete?"
      >
        <div className="confirm-dialog">
          <div className="confirm-dialog-icon"><LuTriangleAlert /></div>
          <h3>Are you sure?</h3>
          <p>
            This will permanently delete <strong>{deleteAnnouncementConfirm?.title || 'this announcement'}</strong>.
            This action cannot be undone.
          </p>
          <div className="form-actions" style={{ justifyContent: 'center' }}>
            <button className="btn-secondary" onClick={() => setDeleteAnnouncementConfirm(null)}>Cancel</button>
            <button className="btn-danger" onClick={handleDeleteAnnouncement}>Delete</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
