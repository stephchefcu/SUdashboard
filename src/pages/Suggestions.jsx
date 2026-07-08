import { useState, useMemo } from 'react';
import { LuTrash2, LuSearch, LuCalendarDays, LuMessageSquare, LuTag, LuImage } from 'react-icons/lu';
import Modal from '../components/Modal';
import { useData } from '../context/DataContext';
import { compressImage } from '../utils/helpers';

export default function Suggestions() {
  const { suggestions = [], deleteSuggestion, saveSuggestion, currentUser, departments = [] } = useData();
  const [search, setSearch] = useState('');
  const [topicFilter, setTopicFilter] = useState('All');
  const [selectedSuggestion, setSelectedSuggestion] = useState(null);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [sugForm, setSugForm] = useState({ topic: 'General', title: '', message: '', photo: '' });
  const [photoError, setPhotoError] = useState('');

  const resetSugForm = () => { setSugForm({ topic: 'General', title: '', message: '', photo: '' }); setPhotoError(''); };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Image must be under 5MB');
      return;
    }
    setPhotoError('');
    try {
      const compressed = await compressImage(file, 800, 0.7);
      setSugForm((prev) => ({ ...prev, photo: compressed }));
    } catch (err) {
      console.error('Suggestion photo error:', err);
      setPhotoError('Failed to process image');
    }
  };

  const handleCreateSuggestion = () => {
    if (!sugForm.title.trim() || !sugForm.message.trim()) return;
    const newSug = {
      id: `sug-${Date.now()}`,
      name: currentUser?.name || 'Member',
      email: currentUser?.email || 'No email',
      author: currentUser?.id,
      topic: sugForm.topic || 'General',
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

  const topics = useMemo(() => {
    const sugList = Array.isArray(suggestions) ? suggestions.map(s => s?.topic).filter(Boolean) : [];
    const deptList = Array.isArray(departments) ? departments.map(d => d?.name).filter(Boolean) : [];
    const combined = Array.from(new Set([...deptList, ...sugList]));
    return ['All', ...(combined.length > 0 ? combined : ['General'])];
  }, [suggestions, departments]);

  const [deleteConfirm, setDeleteConfirm] = useState(null);

  const handleDelete = (sugId, e) => {
    e.stopPropagation();
    setDeleteConfirm(sugId);
  };

  const filtered = useMemo(() => {
    const list = Array.isArray(suggestions) ? suggestions : [];
    return list.filter((sug) => {
      if (!sug) return false;
      if (!currentUser?.isAdmin && sug.email !== currentUser?.email && sug.author !== currentUser?.id) {
        return false;
      }
      const matchesTopic = topicFilter === 'All' || sug.topic === topicFilter;
      const matchesSearch =
        (sug.name || '').toLowerCase().includes(search.toLowerCase()) ||
        (sug.email || '').toLowerCase().includes(search.toLowerCase()) ||
        (sug.message || '').toLowerCase().includes(search.toLowerCase());
      return matchesTopic && matchesSearch;
    }).sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  }, [suggestions, topicFilter, search, currentUser]);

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
      {/* Page Header */}
      <div className="page-header" style={{ marginBottom: 'var(--space-lg)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1>Student Voice Suggestions</h1>
          <p>{currentUser?.isAdmin ? 'Review suggestions and feedback sent in by students and team members.' : 'Submit and track your feedback and suggestions for the Student Union.'}</p>
        </div>
        <button
          onClick={() => setSubmitModalOpen(true)}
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
          + Submit Suggestion
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)', marginBottom: 'var(--space-lg)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-md)' }}>
          {/* Topic Filters */}
          <div className="team-filters" style={{ margin: 0 }}>
            {topics.map((t) => (
              <button
                key={t}
                className={`filter-btn ${topicFilter === t ? 'active' : ''}`}
                onClick={() => setTopicFilter(t)}
                style={{
                  background: topicFilter === t ? 'var(--accent-start)' : 'white',
                  borderColor: topicFilter === t ? 'var(--accent-start)' : 'var(--border-subtle)',
                  color: topicFilter === t ? 'white' : 'var(--text-secondary)'
                }}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Search bar */}
          <div className="search-input">
            <LuSearch />
            <input
              type="text"
              placeholder="Search suggestions..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {filtered.map((sug) => (
          <div
            key={sug.id}
            onClick={() => setSelectedSuggestion(sug)}
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '10px',
              padding: '18px 24px',
              cursor: 'pointer',
              transition: 'border-color 0.2s',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              position: 'relative'
            }}
            className="hover-card-border"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  background: 'rgba(156, 27, 47, 0.08)',
                  color: 'var(--accent-start)',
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
                <span style={{
                  fontSize: '0.68rem',
                  fontWeight: 650,
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-secondary)',
                  padding: '2px 8px',
                  borderRadius: '4px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}>
                  <LuTag size={10} /> {sug.topic}
                </span>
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
                <img src={sug.photo} alt="" style={{ width: '44px', height: '44px', borderRadius: '8px', objectFit: 'cover', border: '1px solid var(--border-subtle)', flexShrink: 0 }} />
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
          <div style={{ padding: '48px', textAlign: 'center', background: 'var(--bg-card)', border: '1px dashed var(--border-subtle)', borderRadius: '12px' }}>
            <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.88rem' }}>No suggestions found in this queue.</p>
          </div>
        )}
      </div>

      {/* View Suggestion Detail Modal */}
      <Modal
        isOpen={!!selectedSuggestion}
        onClose={() => setSelectedSuggestion(null)}
        title="Student Suggestion"
      >
        {selectedSuggestion && (
          <div className="modal-body" style={{ minWidth: '320px', maxWidth: '480px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
              <div style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: 'rgba(156, 27, 47, 0.08)',
                color: 'var(--accent-start)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <LuMessageSquare size={20} />
              </div>
              <div>
                <h3 style={{ fontSize: '1.05rem', margin: 0, fontWeight: 650, color: 'var(--text-primary)' }}>{selectedSuggestion.name}</h3>
                <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{selectedSuggestion.email}</p>
              </div>
            </div>

            {selectedSuggestion.title && (
              <h2 style={{ fontSize: '1.2rem', fontWeight: 750, color: 'var(--text-primary)', margin: '0 0 14px' }}>{selectedSuggestion.title}</h2>
            )}

            <div style={{ display: 'flex', gap: '16px', background: 'var(--bg-secondary)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-subtle)', marginBottom: '18px', fontSize: '0.8rem', color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
              <div><strong>Topic:</strong> {selectedSuggestion.topic}</div>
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
                borderRadius: '6px',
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
                <img src={selectedSuggestion.photo} alt="Suggestion attachment" style={{ width: '100%', borderRadius: '10px', border: '1px solid var(--border-subtle)', display: 'block' }} />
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
        title="Confirm Delete"
      >
        <div style={{ padding: '10px 0', textAlign: 'center' }}>
          <p style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', marginBottom: '24px' }}>
            Are you sure you want to permanently delete this suggestion?
          </p>
          <div className="form-actions" style={{ justifyContent: 'center', gap: '12px' }}>
            <button className="btn-secondary" onClick={() => setDeleteConfirm(null)}>Cancel</button>
            <button
              className="btn-primary"
              onClick={() => {
                deleteSuggestion(deleteConfirm);
                setDeleteConfirm(null);
                setSelectedSuggestion(null);
              }}
              style={{ background: 'var(--accent-start)', color: 'white', border: 'none' }}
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
        title="Submit Suggestion"
      >
        <div className="modal-body">
          <div className="form-group">
            <label>Title *</label>
            <input
              className="form-input"
              value={sugForm.title}
              onChange={(e) => setSugForm({ ...sugForm, title: e.target.value })}
              placeholder="A short headline for your feedback"
            />
          </div>
          <div className="form-group">
            <label>Topic Category</label>
            <select className="form-select" value={sugForm.topic} onChange={(e) => setSugForm({ ...sugForm, topic: e.target.value })}>
              {topics.filter(t => t !== 'All').map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label>Description *</label>
            <textarea
              className="form-textarea"
              value={sugForm.message}
              onChange={(e) => setSugForm({ ...sugForm, message: e.target.value })}
              placeholder="Describe your idea or feedback..."
              style={{ minHeight: '120px' }}
            />
          </div>
          <div className="form-group">
            <label>Photo (optional)</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', padding: '8px 14px', borderRadius: '8px', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}>
                <LuImage size={16} /> {sugForm.photo ? 'Change photo' : 'Attach photo'}
                <input type="file" accept="image/*" onChange={handlePhotoUpload} style={{ display: 'none' }} />
              </label>
              {sugForm.photo && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <img src={sugForm.photo} alt="Preview" style={{ width: '52px', height: '52px', borderRadius: '8px', objectFit: 'cover', border: '1px solid var(--border-subtle)' }} />
                  <button type="button" onClick={() => setSugForm((prev) => ({ ...prev, photo: '' }))} style={{ background: 'none', border: 'none', color: 'var(--color-urgent, #ef4444)', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>Remove</button>
                </div>
              )}
            </div>
            {photoError && <span style={{ fontSize: '0.78rem', color: 'var(--color-urgent, #ef4444)', marginTop: '6px', display: 'block', fontWeight: 600 }}>{photoError}</span>}
          </div>
          <div className="form-actions" style={{ justifyContent: 'flex-end', gap: '12px', marginTop: '16px' }}>
            <button className="btn-secondary" onClick={() => { setSubmitModalOpen(false); resetSugForm(); }}>Cancel</button>
            <button className="btn-primary" onClick={handleCreateSuggestion} style={{ background: 'var(--accent-start)', color: 'white', border: 'none' }}>Submit</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
