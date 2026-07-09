import { useState, useMemo, useEffect, useRef } from 'react';
import { LuPin, LuPlus, LuPencil, LuTrash2, LuTriangleAlert, LuEye } from 'react-icons/lu';
import Modal from '../components/Modal';
import { useData } from '../context/DataContext';
import { generateId } from '../utils/helpers';

// Admin-only "seen by X / Y" badge for an announcement. Subscribes to the
// announcement's `reads` subcollection.
function ReadReceipt({ announcementId, total }) {
  const { subscribeAnnouncementReads } = useData();
  const [count, setCount] = useState(null);
  useEffect(() => {
    if (!subscribeAnnouncementReads) return undefined;
    const unsub = subscribeAnnouncementReads(announcementId, (uids) => setCount(uids.length));
    return () => unsub && unsub();
  }, [announcementId, subscribeAnnouncementReads]);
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
    saveAnnouncement: saveAnnouncementCtx,
    deleteAnnouncement: delAnnouncementCtx,
    markAnnouncementRead,
    currentUser,
  } = useData();

  // Announcement Modal & Form State
  const [announcementModalOpen, setAnnouncementModalOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState(null);
  const [deleteAnnouncementConfirm, setDeleteAnnouncementConfirm] = useState(null);
  const [announcementForm, setAnnouncementForm] = useState({});
  const [authorSearch, setAuthorSearch] = useState('');

  // Authors filtered by the search box (name / role / department).
  const authorOptions = useMemo(() => {
    const list = Array.isArray(members) ? members : [];
    const q = authorSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((m) => m && (
      (m.name || '').toLowerCase().includes(q) ||
      (m.role || '').toLowerCase().includes(q) ||
      (m.department || '').toLowerCase().includes(q)
    ));
  }, [members, authorSearch]);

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
    const announcement = {
      ...announcementForm,
      id: editingAnnouncement ? editingAnnouncement.id : generateId('announcement'),
      author: announcementForm.author || currentUser?.id || 'admin',
      pinned: announcementForm.pinned === true || announcementForm.pinned === 'true',
      date: announcementForm.date || new Date().toISOString().split('T')[0],
      priority: announcementForm.priority || 'normal',
    };
    saveAnnouncementCtx(announcement);
    setAnnouncementModalOpen(false);
    setAnnouncementForm({});
  };

  const handleDeleteAnnouncement = () => {
    if (!deleteAnnouncementConfirm) return;
    delAnnouncementCtx(deleteAnnouncementConfirm);
    setDeleteAnnouncementConfirm(null);
  };

  const sortedAnnouncements = useMemo(() => {
    const safeAnnouncements = Array.isArray(announcements) ? announcements : [];
    return [...safeAnnouncements].filter(Boolean).sort((a, b) => {
      if (a?.pinned !== b?.pinned) return b?.pinned ? 1 : -1;
      return new Date(b?.date || 0) - new Date(a?.date || 0);
    });
  }, [announcements]);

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
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1>Announcements</h1>
          <p>Important updates and official notices from the Student Union Team.</p>
        </div>
        {currentUser?.isAdmin && (
          <button
            onClick={openAddAnnouncement}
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
            <LuPlus /> Add Announcement
          </button>
        )}
      </div>

      <div className="announcements-list" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
        {sortedAnnouncements.map((a) => (
          <div
            key={a.id}
            className={`announcement-card ${a.pinned ? 'pinned' : ''} ${a.priority === 'urgent' ? 'urgent' : ''}`}
            style={{ position: 'relative' }}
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
              </div>
              <span className="announcement-date" style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span>{formatDate(a.date)} · By {getAuthorName(a.author)}</span>
                {currentUser?.isAdmin && <ReadReceipt announcementId={a.id} total={members.length} />}
              </span>

              {currentUser?.isAdmin && (
                <div className="card-actions" style={{ position: 'absolute', top: '16px', right: '16px', display: 'flex', gap: '4px', zIndex: 10 }}>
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
        title={`${editingAnnouncement ? 'Edit' : 'Add'} Announcement`}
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
            <div className="form-group">
              <label>Pinned</label>
              <select className="form-select" value={announcementForm.pinned ? 'true' : 'false'} onChange={(e) => handleAnnouncementFormChange('pinned', e.target.value === 'true')}>
                <option value="false">No</option>
                <option value="true">Yes</option>
              </select>
            </div>
          </div>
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
            </select>
            {authorSearch && authorOptions.length === 0 && (
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>No members match “{authorSearch}”.</span>
            )}
          </div>
          <div className="form-actions">
            <button className="btn-secondary" onClick={() => setAnnouncementModalOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={handleSaveAnnouncement}>
              {editingAnnouncement ? 'Save Changes' : 'Add Announcement'}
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
