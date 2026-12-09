import { useState } from 'react';
import Modal from './Modal';
import { Field, FieldRow, Segmented } from './ui';
import { useSession, useActions } from '../context/DataContext';
import { generateId } from '../utils/helpers';
import { NOTICE_TONES, toLocalInput, fromLocalInput, startLabel } from '../utils/notices';

const blank = () => ({ title: '', body: '', tone: 'info', start: toLocalInput(new Date().toISOString()), endMode: 'never', end: '', telegram: false });

const formFrom = (n) => (n ? {
  title: n.title || '', body: n.body || '', tone: n.tone || 'info',
  start: toLocalInput(n.startsAt), endMode: n.endsAt ? 'at' : 'never', end: toLocalInput(n.endsAt), telegram: !!n.telegram,
} : blank());

/**
 * Admins: post or edit a dashboard notice — a message at the top of everyone's
 * dashboard from a start time until an end time or until it's removed, and
 * optionally sent on Telegram once when it starts. Props: notice (to edit) or
 * null (new), onClose.
 */
export default function NoticeForm({ notice, onClose }) {
  const { currentUser } = useSession();
  const { saveNotice } = useActions();
  const [form, setForm] = useState(() => formFrom(notice));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const sentAt = notice?.telegramSentAt;

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!form.title.trim()) errs.title = 'Give it a short title.';
    if (!form.start) errs.start = 'Pick when it starts showing.';
    if (form.endMode === 'at') {
      if (!form.end) errs.end = 'Pick when it stops showing.';
      else if (form.start && new Date(form.end) <= new Date(form.start)) errs.end = 'The end must be after the start.';
      else if (new Date(form.end) <= new Date()) errs.end = 'That time has already passed.';
    }
    setErrors(errs);
    if (Object.keys(errs).length) {
      document.getElementById(`notice-${Object.keys(errs)[0]}`)?.focus();
      return;
    }
    const now = new Date().toISOString();
    const item = {
      id: notice?.id || generateId('notice'),
      title: form.title.trim(),
      body: form.body.trim(),
      tone: form.tone,
      startsAt: fromLocalInput(form.start),
      endsAt: form.endMode === 'at' ? fromLocalInput(form.end) : null,
      telegram: form.telegram,
      // The server sends a ticked one once, when it starts (and stamps telegramSentAt).
      telegramPending: form.telegram && !sentAt,
      createdBy: notice?.createdBy || currentUser?.uid || currentUser?.id,
      createdAt: notice?.createdAt || now,
      ...(notice ? { updatedAt: now } : {}),
      ...(sentAt ? { telegramSentAt: sentAt } : {}),
    };
    setSaving(true);
    try {
      await saveNotice(item, notice ? { base: notice } : undefined);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={notice ? 'Edit notice' : 'Post a notice'} subtitle="Shown at the top of everyone’s dashboard.">
      <form className="ui-form" onSubmit={submit} noValidate>
        <Field label="Title" required error={errors.title}>
          <input id="notice-title" className="form-input" value={form.title} maxLength={140} onChange={(e) => set('title', e.target.value)} placeholder="e.g. The office is closed on Friday" autoFocus />
        </Field>
        <Field label="Message" optional>
          <textarea className="form-textarea" rows={4} value={form.body} maxLength={2000} onChange={(e) => set('body', e.target.value)} placeholder="The details, if any" />
        </Field>
        <Field label="Kind" hint="Important notices are red and come first.">
          <Segmented label="Kind" value={form.tone} onChange={(v) => set('tone', v)} options={NOTICE_TONES.map((t) => ({ value: t.key, label: t.label }))} />
        </Field>
        <FieldRow>
          <Field label="Starts showing" required error={errors.start}>
            <input id="notice-start" type="datetime-local" className="form-input" value={form.start} onChange={(e) => set('start', e.target.value)} />
          </Field>
          <Field label="Stops showing">
            <select className="form-select" value={form.endMode} onChange={(e) => set('endMode', e.target.value)}>
              <option value="never">When I remove it</option>
              <option value="at">At a set time</option>
            </select>
          </Field>
        </FieldRow>
        {form.endMode === 'at' && (
          <Field label="Stop at" required error={errors.end}>
            <input id="notice-end" type="datetime-local" className="form-input" value={form.end} min={form.start || undefined} onChange={(e) => set('end', e.target.value)} />
          </Field>
        )}
        <label className="ui-check">
          <input type="checkbox" checked={form.telegram} disabled={!!sentAt} onChange={(e) => set('telegram', e.target.checked)} />
          <span>
            Also send on Telegram
            <small>{sentAt
              ? `Sent on ${startLabel({ startsAt: sentAt })}.`
              : 'To every member who has Telegram connected, and the SU group — once, when it starts.'}</small>
          </span>
        </label>
        <div className="ui-form-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={saving}>{notice ? 'Save changes' : 'Post notice'}</button>
        </div>
      </form>
    </Modal>
  );
}
