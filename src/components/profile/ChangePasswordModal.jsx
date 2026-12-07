import { useState, useEffect } from 'react';
import { useActions } from '../../context/DataContext';
import Modal from '../Modal';
import { Field } from '../ui';

/** "Change password" dialog on your own profile. */
export default function ChangePasswordModal({ onClose }) {
  const { changePassword, checkPasswordPolicy, getMinPasswordLength } = useActions();
  // Live minimum from the server policy, for the field hint. Null => omit it
  // rather than print a number that might contradict what Firebase enforces.
  const [minPwLength, setMinPwLength] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getMinPasswordLength?.().then((n) => { if (!cancelled) setMinPwLength(n); });
    return () => { cancelled = true; };
  }, [getMinPasswordLength]);
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    // Validated against the live server policy (fails open — the server still
    // enforces and its rejection is translated in changeAccountPassword).
    const policyError = await checkPasswordPolicy?.(form.next);
    if (policyError) { setError(policyError); return; }
    if (form.next !== form.confirm) { setError('New passwords do not match.'); return; }
    setSaving(true);
    try {
      await changePassword(form.current, form.next);
      setDone(true);
      setForm({ current: '', next: '', confirm: '' });
      setTimeout(onClose, 1500);
    } catch (err) {
      setError(err.message || 'Failed to change password.');
    } finally {
      setSaving(false);
    }
  };

  const field = (key) => ({ value: form[key], onChange: (e) => setForm((p) => ({ ...p, [key]: e.target.value })) });

  return (
    <Modal isOpen onClose={onClose} title="Change password">
      <form onSubmit={handleSubmit} className="ui-form">
        <Field label="Current password" required>
          <input type="password" required autoComplete="current-password" {...field('current')} className="form-input" />
        </Field>
        <Field label="New password" required hint={minPwLength ? `At least ${minPwLength} characters.` : undefined}>
          <input type="password" required autoComplete="new-password" {...field('next')} className="form-input" />
        </Field>
        <Field label="Confirm new password" required error={error || undefined}>
          <input type="password" required autoComplete="new-password" {...field('confirm')} className="form-input" />
        </Field>
        {done && <div className="ui-notice" style={{ color: 'var(--success)', background: 'var(--success-bg)', borderColor: 'var(--success-border)' }}>Password updated!</div>}
        <div className="ui-form-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Update password'}</button>
        </div>
      </form>
    </Modal>
  );
}
