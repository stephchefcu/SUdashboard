import { useState, useMemo, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LuTrash2, LuImage, LuPlus, LuLightbulb, LuLock, LuArrowRight } from 'react-icons/lu';
import { Field, Toolbar, SearchBox, Segmented, Badge, PastLink, BackToList } from '../components/ui';
import { useRememberedView } from '../hooks/useRememberedView';
import Modal from '../components/Modal';
import { useSession, usePeople, useWork, useChatState, useActions } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { compressImage } from '../utils/helpers';
import { IDEA_STATUSES, ideaStatus, ideaStatusLabel, hasNewAnswer, outcomeRoute } from '../utils/ideas';
import PageHeader from '../components/PageHeader';

const DECIDED = new Set(['done', 'not-now']);

const formatDateTime = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return String(dateStr).length <= 10 ? date : `${date}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};

/** The admin's answer: status, a reply, what it led to. Saving tells the author privately. */
function AnswerForm({ suggestion, onSaved }) {
  const { currentUser } = useSession();
  const { projects = [], events = [] } = useWork();
  const { answerSuggestion } = useActions();
  const { notify } = useNotify();
  const [status, setStatus] = useState(ideaStatus(suggestion));
  const [reply, setReply] = useState(suggestion.reply || '');
  const [outcome, setOutcome] = useState(suggestion.outcome ? `${suggestion.outcome.col}:${suggestion.outcome.id}` : '');
  const [saving, setSaving] = useState(false);
  const options = useMemo(() => [
    ...projects.filter((p) => p && p.title && p.status !== 'denied').map((p) => ({ v: `projects:${p.id}`, label: `Project · ${p.title}`, col: 'projects', id: p.id, title: p.title })),
    ...events.filter((e) => e && e.title && e.status !== 'denied').map((e) => ({ v: `events:${e.id}`, label: `Event · ${e.title}`, col: 'events', id: e.id, title: e.title })),
  ], [projects, events]);
  // Keep the saved link selectable even if that item isn't loaded any more.
  const saved = suggestion.outcome && !options.some((o) => o.v === `${suggestion.outcome.col}:${suggestion.outcome.id}`)
    ? [{ v: `${suggestion.outcome.col}:${suggestion.outcome.id}`, label: suggestion.outcome.title, ...suggestion.outcome }] : [];
  const all = [...saved, ...options];

  const save = async () => {
    const o = all.find((x) => x.v === outcome);
    setSaving(true);
    try {
      await answerSuggestion({
        ...suggestion,
        status,
        reply: reply.trim(),
        outcome: o ? { col: o.col, id: String(o.id), title: String(o.title).slice(0, 120) } : null,
        answeredAt: new Date().toISOString(),
        answeredBy: currentUser?.uid || currentUser?.id,
      }, { base: suggestion });
      notify(status === 'done' ? 'Saved. They’ll hear about it, with a thank-you on their profile.' : 'Saved. They’ll hear about it on Telegram and their dashboard.', 'success');
      onSaved?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="idea-answer-form">
      <div className="form-label">Your answer</div>
      <Field label="Status">
        <select className="form-select" value={status} onChange={(e) => setStatus(e.target.value)}>
          {IDEA_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </Field>
      <Field label="Reply" optional hint="Only they and the admins see it.">
        <textarea className="form-textarea" rows={3} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="e.g. Great idea — we’re adding it to Freshers Week." />
      </Field>
      <Field label="What came of it" optional hint={status === 'done' ? 'Marked done: they also get a thank-you on their profile, naming this.' : 'A project or event it led to.'}>
        <select className="form-select" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
          <option value="">Nothing to link</option>
          {all.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
        </select>
      </Field>
      <div className="ui-form-actions">
        <button type="button" className="btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save and tell them'}</button>
      </div>
    </div>
  );
}

/** What the author (and admins) see of the answer. */
function AnswerView({ suggestion }) {
  if (!suggestion.answeredAt) {
    return <div className="idea-answer is-waiting">No answer yet — the admins will reply here, and on Telegram.</div>;
  }
  const route = outcomeRoute(suggestion.outcome);
  return (
    <div className="idea-answer">
      <div className="idea-answer-head"><Badge status={ideaStatus(suggestion)}>{ideaStatusLabel(suggestion)}</Badge> <span>{formatDateTime(suggestion.answeredAt)}</span></div>
      {suggestion.reply && <p className="idea-answer-reply">{suggestion.reply}</p>}
      {suggestion.outcome?.title && (
        <div className="idea-answer-led">
          <LuArrowRight aria-hidden="true" /> It led to:{' '}
          {route ? <Link to={route} className="ui-inline-link">{suggestion.outcome.title}</Link> : <strong>{suggestion.outcome.title}</strong>}
        </div>
      )}
    </div>
  );
}

export default function Suggestions() {
  const { currentUser } = useSession();
  const { suggestions = [] } = usePeople();
  const { ideasSeen = {} } = useChatState();
  const { deleteSuggestion, saveSuggestion, markIdeaSeen } = useActions();
  const { confirm } = useNotify();
  const isAdmin = !!currentUser?.isAdmin;
  const [search, setSearch] = useState('');
  // Admins see everyone's; "Mine" narrows to their own (members only ever see theirs).
  const [scope, setScope] = useRememberedView('suggestions:scope', 'all', ['all', 'mine']);
  const [showPast, setShowPast] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [sugForm, setSugForm] = useState({ title: '', message: '', photo: '' });
  const [photoError, setPhotoError] = useState('');
  const isMine = (s) => s.author === currentUser?.id || (!s.author && s.email === currentUser?.email);

  // ?open=<id> (Needs you, Telegram) opens that one.
  const [params, setParams] = useSearchParams();
  const openParam = params.get('open');
  useEffect(() => {
    if (!openParam || !suggestions.some((s) => s && s.id === openParam)) return;
    setOpenId(openParam);
    setParams((p) => { const n = new URLSearchParams(p); n.delete('open'); return n; }, { replace: true });
  }, [openParam, suggestions, setParams]);
  const selected = openId ? suggestions.find((s) => s && s.id === openId) : null;

  // Opening your own answered suggestion counts as reading the answer.
  useEffect(() => {
    if (selected && isMine(selected) && hasNewAnswer(selected, ideasSeen)) markIdeaSeen(selected.id);
  }, [selected, ideasSeen]); // eslint-disable-line react-hooks/exhaustive-deps

  const resetSugForm = () => { setSugForm({ title: '', message: '', photo: '' }); setPhotoError(''); };
  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so picking the same file again after an error retries
    if (!file) return;
    setPhotoError('');
    try {
      const compressed = await compressImage(file, 800, 0.7, { maxChars: 280000 }); // the rules cap it at 300K
      setSugForm((prev) => ({ ...prev, photo: compressed }));
    } catch (err) {
      console.error('Suggestion photo error:', err);
      setPhotoError(err?.message || 'Could not use this photo. Please try a different one.');
    }
  };
  const handleCreateSuggestion = () => {
    if (!sugForm.title.trim() || !sugForm.message.trim()) return;
    saveSuggestion({
      id: `sug-${Date.now()}`,
      name: currentUser?.name || 'Member',
      email: currentUser?.email || 'No email',
      author: currentUser?.id,
      title: sugForm.title.trim(),
      message: sugForm.message.trim(),
      photo: sugForm.photo || '',
      date: new Date().toISOString(),
      status: 'new',
    });
    setSubmitModalOpen(false);
    resetSugForm();
  };
  const handleDelete = async (s) => {
    if (await confirm({ title: 'Delete this suggestion?', message: 'It’s deleted for good, for the author too.', confirmText: 'Delete', tone: 'danger' })) {
      deleteSuggestion(s.id);
      setOpenId(null);
    }
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (Array.isArray(suggestions) ? suggestions : []).filter((s) => {
      if (!s) return false;
      if (!isMine(s) && (!isAdmin || scope === 'mine')) return false;
      return !q || [s.name, s.email, s.title, s.message, s.reply].some((x) => String(x || '').toLowerCase().includes(q));
    }).sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  }, [suggestions, search, currentUser, scope, isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = visible.filter((s) => !DECIDED.has(ideaStatus(s)));
  const past = visible.filter((s) => DECIDED.has(ideaStatus(s)));
  const list = showPast ? past : open;

  return (
    <div>
      <PageHeader
        title="Suggestions"
        subtitle={isAdmin ? 'Ideas and feedback from members — answer them, and say what came of them.' : 'Your ideas and feedback for the Student Union, and what came of them.'}
        actions={<button onClick={() => setSubmitModalOpen(true)} className="btn-primary"><LuPlus /> Make a suggestion</button>}
      />

      <Toolbar search={<SearchBox value={search} onChange={setSearch} placeholder="Search suggestions…" />}>
        {showPast
          ? <BackToList onClick={() => setShowPast(false)}>Back to open suggestions</BackToList>
          : isAdmin && (
            <Segmented label="Whose suggestions" value={scope} onChange={setScope}
              options={[{ value: 'all', label: 'All suggestions' }, { value: 'mine', label: 'My suggestions' }]} />
          )}
      </Toolbar>

      {!isAdmin && (
        <p className="idea-private-note"><LuLock aria-hidden="true" /> Only you and the admins see your suggestions and their answers.</p>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {list.map((s) => {
          const fresh = isMine(s) && hasNewAnswer(s, ideasSeen);
          return (
            <div key={s.id} className="ui-card idea-card">
              <span className="idea-icon" aria-hidden="true"><LuLightbulb /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <button type="button" className="ui-item-title idea-title" onClick={() => setOpenId(s.id)}>{s.title || 'Suggestion'}</button>
                <p className="idea-excerpt">{s.message}</p>
                <div className="idea-meta">
                  <Badge status={ideaStatus(s)}>{ideaStatusLabel(s)}</Badge>
                  {fresh && <Badge tone="info">New answer</Badge>}
                  {isAdmin && !isMine(s) && <span>{s.name}</span>}
                  <span>{formatDateTime(s.date)}</span>
                </div>
              </div>
              {s.photo && <img src={s.photo} alt="" className="idea-thumb" />}
            </div>
          );
        })}
        {list.length === 0 && (
          <div className="ui-card ui-empty" style={{ textAlign: 'center', padding: '36px' }}>
            {showPast ? 'Nothing decided yet.' : search ? 'No suggestions match.' : isAdmin ? 'No open suggestions.' : 'No open suggestions. Got an idea? “Make a suggestion”.'}
          </div>
        )}
      </div>
      {!showPast && past.length > 0 && <PastLink onClick={() => setShowPast(true)} count={past.length}>See done and “not now”</PastLink>}

      <Modal isOpen={!!selected} onClose={() => setOpenId(null)} title="Suggestion" size="lg">
        {selected && (
          <div className="ui-form">
            <div>
              <h2 className="ui-detail-title" style={{ marginBottom: '4px' }}>{selected.title || 'Suggestion'}</h2>
              <div className="idea-meta">
                {(isAdmin || !isMine(selected)) && <span>{selected.name}{selected.email && isAdmin ? ` · ${selected.email}` : ''}</span>}
                <span>{formatDateTime(selected.date)}</span>
              </div>
            </div>
            <div className="idea-message">{selected.message}</div>
            {selected.photo && <img src={selected.photo} alt="Attached to the suggestion" className="idea-photo" />}
            <AnswerView suggestion={selected} />
            {isAdmin && <AnswerForm key={`${selected.id}-${selected.answeredAt || ''}`} suggestion={selected} />}
            <div className="ui-form-actions">
              {isAdmin && <button type="button" className="btn-danger" onClick={() => handleDelete(selected)}><LuTrash2 aria-hidden="true" /> Delete</button>}
              <button type="button" className="btn-secondary" onClick={() => setOpenId(null)}>Close</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={submitModalOpen}
        onClose={() => { setSubmitModalOpen(false); resetSugForm(); }}
        title="Make a suggestion"
        subtitle="Private: only you and the admins see it. You’ll hear back here and on Telegram."
      >
        <div className="ui-form">
          <Field label="Title" required>
            <input className="form-input" value={sugForm.title} onChange={(e) => setSugForm({ ...sugForm, title: e.target.value })} placeholder="A short headline" maxLength={200} autoFocus />
          </Field>
          <Field label="Details" required>
            <textarea className="form-textarea" rows={5} value={sugForm.message} onChange={(e) => setSugForm({ ...sugForm, message: e.target.value })} placeholder="Describe your idea or feedback" maxLength={5000} />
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
