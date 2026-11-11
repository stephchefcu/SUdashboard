import { useState, useMemo, useEffect, useRef } from 'react';
import { LuPin, LuPlus, LuPencil, LuTrash2, LuTriangleAlert, LuEye, LuCheck, LuX } from 'react-icons/lu';
import { useSearchParams } from 'react-router-dom';
import Modal from '../components/Modal';
import { useData } from '../context/DataContext';
import { needsApproval } from '../utils/permissions';
import { generateId, isArchivedMember } from '../utils/helpers';
import PageHeader from '../components/PageHeader';

// Admin-only "seen by X / Y" badge for an announcement. Subscribes to the
// announcement's `reads` subcollection.
// Former (archived) members are left out of both sides of the ratio, so a fully
// read announcement can actually reach "N / N".
function ReadReceipt({ announcementId, total, archivedIds }) {
  const { subscribeAnnouncementReads } = useData();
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
  const {
    announcements,
    members = [],
    activeMembers = [],
    saveAnnouncement: saveAnnouncementCtx,
    deleteAnnouncement: delAnnouncementCtx,
    markAnnouncementRead,
    currentUser,
    settings = {},
  } = useData();

  // ?open=<id> (the bot's "Open in dashboard") scrolls to that announcement and
  // highlights it for a moment.
  const [searchParams, setSearchParams] = useSearchParams();
  const openParam = searchParams.get('open');
  const [highlightId, setHighlightId] = useState(null);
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
          <button onClick={openAddAnnouncement} className="btn-primary"><LuPlus /> {mustPropose ? 'Propose Announcement' : 'Add Announcement'}</button>
        )}
      />

      <div className="announcements-list" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
        {sortedAnnouncements.map((a) => (
          <div
            key={a.id}
            id={`announcement-${a.id}`}
            className={`announcement-card ${a.pinned ? 'pinned' : ''} ${a.priority === 'urgent' ? 'urgent' : ''}`}
            style={{ position: 'relative', ...(highlightId === String(a.id) ? { boxShadow: '0 0 0 3px var(--accent-start)', transition: 'box-shadow 0.3s' } : {}) }}
          >
            <div className="announcement-header" style={{ paddingRight: '60px' }}>
              <div className="announcement-title">
                {a.pinned && <LuPin style={{ fontSize: '0.85rem', color: 'var(--accent-start)' }} />}
                {a.title}
                {a.priority === 'urgent' && (
                  <span
                    style={{
                      fontSize: '0.6rem',
                      padding: '1px 6px',
                      borderRadius: 'var(--radius-full)',
                      background: 'rgba(239,68,68,0.15)',
                      color: 'var(--color-urgent)',
                      fontWeight: 600,
                    }}
                  >
                    Urgent
                  </span>
                )}
                {a.status === 'proposed' && (
                  <span style={{ fontSize: '0.6rem', padding: '1px 6px', borderRadius: 'var(--radius-full)', background: 'rgba(245,158,11,0.16)', color: 'var(--color-medium)', fontWeight: 600 }}>
                    Pending approval
                  </span>
                )}
                {a.status === 'denied' && (
                  <span style={{ fontSize: '0.6rem', padding: '1px 6px', borderRadius: 'var(--radius-full)', background: 'rgba(148,163,184,0.18)', color: 'var(--text-muted)', fontWeight: 600 }}>
                    Not approved
                  </span>
                )}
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
        {sortedAnnouncements.length === 0 && (
          <div className="empty-state">
            <h3>No announcements found</h3>
            <p>Write an announcement to keep the SU team updated.</p>
          </div>
        )}
      </div>

      {/* Add / Edit Announcement Modal */}
      <Modal
        isOpen={announcementModalOpen}
        onClose={() => setAnnouncementModalOpen(false)}
        title={`${editingAnnouncement ? 'Edit' : (mustPropose ? 'Propose' : 'Add')} Announcement`}
      >
        <div className="modal-body">
          <div className="form-group">
            <label>Title</label>
            <input className="form-input" value={announcementForm.title || ''} onChange={(e) => handleAnnouncementFormChange('title', e.target.value)} placeholder="Announcement title" />
          </div>
          <div className="form-group">
            <label>Content</label>
            <textarea className="form-textarea" value={announcementForm.content || ''} onChange={(e) => handleAnnouncementFormChange('content', e.target.value)} placeholder="Announcement content..." style={{ minHeight: '120px' }} />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Priority</label>
              <select className="form-select" value={announcementForm.priority || 'normal'} onChange={(e) => handleAnnouncementFormChange('priority', e.target.value)}>
                <option value="normal">Normal</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            {isAdmin && (
              <div className="form-group">
                <label>Pinned</label>
                <select className="form-select" value={announcementForm.pinned ? 'true' : 'false'} onChange={(e) => handleAnnouncementFormChange('pinned', e.target.value === 'true')}>
                  <option value="false">No</option>
                  <option value="true">Yes</option>
                </select>
              </div>
            )}
          </div>
          {isAdmin && (
            <div className="form-group">
              <label>Author</label>
              <input
                className="form-input"
                value={authorSearch}
                onChange={(e) => setAuthorSearch(e.target.value)}
                placeholder="Search author by name, role, or department..."
                style={{ marginBottom: '8px' }}
              />
              <select className="form-select" value={announcementForm.author || ''} onChange={(e) => handleAnnouncementFormChange('author', e.target.value)}>
                <option value="">Select author</option>
                {authorOptions.map((m) => <option key={m.id} value={m.id}>{m.name}{m.role ? ` — ${m.role}` : ''}</option>)}
                {/* Keep an existing author shown when editing, even if they're
                    filtered out or have since been archived. */}
                {announcementForm.author && !authorOptions.some((m) => m.id === announcementForm.author) && (
                  <option value={announcementForm.author}>{members.find((m) => m.id === announcementForm.author)?.name || 'Current author'}</option>
                )}
              </select>
              {authorSearch && authorOptions.length === 0 && (
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>No members match “{authorSearch}”.</span>
              )}
            </div>
          )}
          {mustPropose && !editingAnnouncement && (
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '4px 0 0' }}>
              Your announcement will be sent to an admin for approval before it's published to the team.
            </p>
          )}
          <div className="form-actions">
            <button className="btn-secondary" onClick={() => setAnnouncementModalOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={handleSaveAnnouncement}>
              {editingAnnouncement ? 'Save Changes' : (!mustPropose ? (isAdmin ? 'Add Announcement' : 'Publish') : 'Submit Proposal')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Announcement Confirmation Modal */}
      <Modal
        isOpen={!!deleteAnnouncementConfirm}
        onClose={() => setDeleteAnnouncementConfirm(null)}
        title="Confirm Delete"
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
