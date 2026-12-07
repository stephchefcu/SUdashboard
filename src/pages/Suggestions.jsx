import { useState, useMemo } from 'react';
import { LuTrash2, LuCalendarDays, LuMessageSquare, LuImage, LuPlus } from 'react-icons/lu';
import { Field, Toolbar, SearchBox, Segmented } from '../components/ui';
import { useRememberedView } from '../hooks/useRememberedView';
import Modal from '../components/Modal';
import { useSession, usePeople, useActions } from '../context/DataContext';
import { compressImage } from '../utils/helpers';
import PageHeader from '../components/PageHeader';

export default function Suggestions() {
  const { currentUser } = useSession();
  const { suggestions = [] } = usePeople();
  const { deleteSuggestion, saveSuggestion } = useActions();
  const [search, setSearch] = useState('');
  // Admins see everyone's; "Mine" narrows to their own (members only ever see theirs).
  const [scope, setScope] = useRememberedView('suggestions:scope', 'all', ['all', 'mine']);
  const [selectedSuggestion, setSelectedSuggestion] = useState(null);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [sugForm, setSugForm] = useState({ title: '', message: '', photo: '' });
  const [photoError, setPhotoError] = useState('');

  const resetSugForm = () => { setSugForm({ title: '', message: '', photo: '' }); setPhotoError(''); };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so picking the same file again after an error retries
    if (!file) return;
    setPhotoError('');
    try {
      const compressed = await compressImage(file, 800, 0.7);
      setSugForm((prev) => ({ ...prev, photo: compressed }));
    } catch (err) {
      console.error('Suggestion photo error:', err);
      setPhotoError(err?.message || 'Could not use this photo. Please try a different one.');
    }
  };

  const handleCreateSuggestion = () => {
    if (!sugForm.title.trim() || !sugForm.message.trim()) return;
    const newSug = {
      id: `sug-${Date.now()}`,
      name: currentUser?.name || 'Member',
      email: currentUser?.email || 'No email',
      author: currentUser?.id,
      title: sugForm.title.trim(),
      message: sugForm.message.trim(),
      photo: sugForm.photo || '',
      date: new Date().toISOString(),
      status: 'pending'
    };
    saveSuggestion(newSug);
    setSubmitModalOpen(false);
    resetSugForm();
  };

  const [deleteConfirm, setDeleteConfirm] = useState(null);

  const handleDelete = (sugId, e) => {
    e.stopPropagation();
    setDeleteConfirm(sugId);
  };

  const filtered = useMemo(() => {
    const list = Array.isArray(suggestions) ? suggestions : [];
    return list.filter((sug) => {
      if (!sug) return false;
      const mine = sug.email === currentUser?.email || sug.author === currentUser?.id;
      if (!mine && (!currentUser?.isAdmin || scope === 'mine')) return false;
      const matchesSearch =
        (sug.name || '').toLowerCase().includes(search.toLowerCase()) ||
        (sug.email || '').toLowerCase().includes(search.toLowerCase()) ||
        (sug.title || '').toLowerCase().includes(search.toLowerCase()) ||
        (sug.message || '').toLowerCase().includes(search.toLowerCase());
      return matchesSearch;
    }).sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  }, [suggestions, search, currentUser, scope]);

  const formatDateTime = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    
    const dateFormatted = d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
    const timeFormatted = d.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit'
    });
    
    // Check if dateStr is just a date without a time component
    if (dateStr.length <= 10) {
      return dateFormatted;
    }
    return `${dateFormatted} at ${timeFormatted}`;
  };

  return (
    <div style={{ animation: 'fadeIn 0.3s ease' }}>
      <PageHeader
        title="Suggestions"
        subtitle={currentUser?.isAdmin ? 'Review suggestions and feedback sent in by team members.' : 'Submit and track your feedback and suggestions for the Student Union.'}
        actions={<button onClick={() => setSubmitModalOpen(true)} className="btn-primary"><LuPlus /> Make a suggestion</button>}
      />

      <Toolbar search={<SearchBox value={search} onChange={setSearch} placeholder="Search suggestions…" />}>
        {currentUser?.isAdmin && (
          <Segmented label="Whose suggestions" value={scope} onChange={setScope}
            options={[{ value: 'all', label: 'All suggestions' }, { value: 'mine', label: 'My suggestions' }]} />
        )}
      </Toolbar>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {filtered.map((sug) => (
          <div
            key={sug.id}
            onClick={() => setSelectedSuggestion(sug)}
            style={{ cursor: 'pointer', transition: 'border-color 0.2s', display: 'flex', flexDirection: 'column', gap: '10px', position: 'relative' }}
            className="ui-card hover-card-border"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--accent-soft)',
                  color: 'var(--accent-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <LuMessageSquare size={16} />
                </div>
                <div>
                  <span style={{ fontWeight: 650, fontSize: '0.9rem', color: 'var(--text-primary)' }}>{sug.name}</span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginLeft: '8px' }}>({sug.email})</span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <LuCalendarDays size={12} /> {formatDateTime(sug.date)}
                </span>
                {currentUser?.isAdmin && (
                  <button
                    onClick={(e) => handleDelete(sug.id, e)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      transition: 'color 0.2s'
                    }}
                    className="hover-danger"
                    title="Delete suggestion"
                  >
                    <LuTrash2 size={15} />
                  </button>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              {sug.photo && (
                <img src={sug.photo} alt="" style={{ width: '44px', height: '44px', borderRadius: 'var(--radius-md)', objectFit: 'cover', border: '1px solid var(--border-subtle)', flexShrink: 0 }} />
              )}
              <div style={{ minWidth: 0, flex: 1 }}>
                {sug.title && (
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)', marginBottom: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {sug.title}
                  </div>
                )}
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {sug.message}
                </p>
              </div>
            </div>
          </div>
        ))}

        {filtered.length === 0 && (
          <div style={{ padding: '48px', textAlign: 'center', background: 'var(--bg-card)', border: '1px dashed var(--border-subtle)', borderRadius: 'var(--radius-card)' }}>
            <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.88rem' }}>No suggestions found in this queue.</p>
          </div>
        )}
      </div>

      {/* View Suggestion Detail Modal */}
      <Modal
        isOpen={!!selectedSuggestion}
        onClose={() => setSelectedSuggestion(null)}
        title="Suggestion"
      >
        {selectedSuggestion && (
          <div className="modal-body" style={{ minWidth: '320px', maxWidth: '480px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
              <div style={{
                width: '40px',
                height: '40px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--accent-soft)',
                color: 'var(--accent-text)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <LuMessageSquare size={20} />
              </div>
              <div>
                <h3 className="ui-item-title">{selectedSuggestion.name}</h3>
                <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{selectedSuggestion.email}</p>
              </div>
            </div>

            {selectedSuggestion.title && (
              <h2 className="ui-detail-title" style={{ marginBottom: '14px' }}>{selectedSuggestion.title}</h2>
            )}

            <div style={{ display: 'flex', gap: '16px', background: 'var(--bg-secondary)', padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', marginBottom: '18px', fontSize: '0.8rem', color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
              <div><strong>Submitted:</strong> {formatDateTime(selectedSuggestion.date)}</div>
              {selectedSuggestion.ip && (
                <div><strong>IP:</strong> <span style={{ fontFamily: 'monospace' }}>{selectedSuggestion.ip}</span></div>
              )}
            </div>

            <div style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px', letterSpacing: '0.5px' }}>
                Feedback Message
              </label>
              <div style={{
                fontSize: '0.88rem',
                color: 'var(--text-secondary)',
                background: 'var(--bg-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-sm)',
                padding: '16px',
                lineHeight: '1.6',
                minHeight: '120px',
                whiteSpace: 'pre-wrap'
              }}>
                {selectedSuggestion.message}
              </div>
            </div>

            {selectedSuggestion.photo && (
              <div style={{ marginBottom: '24px' }}>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px', letterSpacing: '0.5px' }}>
                  Attached Photo
                </label>
                <img src={selectedSuggestion.photo} alt="Suggestion attachment" style={{ width: '100%', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', display: 'block' }} />
              </div>
            )}

            <div className="form-actions" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
              {currentUser?.isAdmin && (
                <button
                  className="btn-primary"
                  onClick={(e) => handleDelete(selectedSuggestion.id, e)}
                  style={{ background: 'var(--accent-start)', color: 'white', border: 'none' }}
                >
                  Delete
                </button>
              )}
              <button className="btn-secondary" onClick={() => setSelectedSuggestion(null)}>Close</button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deleteConfirm}
        onClose={() => setDeleteConfirm(null)}
        title="Delete?"
      >
        <div style={{ padding: '10px 0', textAlign: 'center' }}>
          <p style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', marginBottom: '24px' }}>
            Are you sure you want to permanently delete this suggestion?
          </p>
          <div className="form-actions" style={{ justifyContent: 'center', gap: '12px' }}>
            <button className="btn-secondary" onClick={() => setDeleteConfirm(null)}>Cancel</button>
            <button
              className="btn-danger"
              onClick={() => {
                deleteSuggestion(deleteConfirm);
                setDeleteConfirm(null);
                setSelectedSuggestion(null);
              }}
            >
              Delete
            </button>
          </div>
        </div>
      </Modal>

      {/* Submit Suggestion Modal */}
      <Modal
        isOpen={submitModalOpen}
        onClose={() => { setSubmitModalOpen(false); resetSugForm(); }}
        title="Make a suggestion"
        subtitle="Ideas and feedback go to the admins."
      >
        <div className="ui-form">
          <Field label="Title" required>
            <input className="form-input" value={sugForm.title} onChange={(e) => setSugForm({ ...sugForm, title: e.target.value })} placeholder="A short headline" autoFocus />
          </Field>
          <Field label="Details" required>
            <textarea className="form-textarea" rows={5} value={sugForm.message} onChange={(e) => setSugForm({ ...sugForm, message: e.target.value })} placeholder="Describe your idea or feedback" />
          </Field>
          <Field label="Photo" optional error={photoError || undefined}>
            <div className="ui-photo-row" style={{ flexWrap: 'wrap' }}>
              <label className="btn-secondary" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <LuImage aria-hidden="true" /> {sugForm.photo ? 'Change photo' : 'Attach a photo'}
                <input type="file" accept="image/*" onChange={handlePhotoUpload} style={{ display: 'none' }} />
              </label>
              {sugForm.photo && (
                <>
                  <img src={sugForm.photo} alt="Preview" style={{ width: '52px', height: '52px', borderRadius: 'var(--radius-md)', objectFit: 'cover', border: '1px solid var(--border-subtle)' }} />
                  <button type="button" className="ui-link" style={{ color: 'var(--danger)' }} onClick={() => setSugForm((prev) => ({ ...prev, photo: '' }))}>Remove</button>
                </>
              )}
            </div>
          </Field>
          <div className="ui-form-actions">
            <button type="button" className="btn-secondary" onClick={() => { setSubmitModalOpen(false); resetSugForm(); }}>Cancel</button>
            <button type="button" className="btn-primary" onClick={handleCreateSuggestion} disabled={!sugForm.title.trim() || !sugForm.message.trim()}>Send suggestion</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
