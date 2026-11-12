import { useState, useEffect } from 'react';
import { useData } from '../../context/DataContext';

/** "Change Password" dialog on your own profile. */
export default function ChangePasswordModal({ onClose }) {
  const { changePassword, checkPasswordPolicy, getMinPasswordLength } = useData();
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
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '420px', background: 'var(--bg-primary, #fff)', borderRadius: '16px', padding: '28px' }}>
        <h2 style={{ margin: '0 0 16px', fontSize: '1.3rem', color: 'var(--text-primary)' }}>Change Password</h2>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <input type="password" required placeholder="Current password" {...field('current')} className="form-input" style={{ width: '100%' }} />
          <input type="password" required placeholder={minPwLength ? `New password (min ${minPwLength} characters)` : 'New password'} {...field('next')} className="form-input" style={{ width: '100%' }} />
          <input type="password" required placeholder="Confirm new password" {...field('confirm')} className="form-input" style={{ width: '100%' }} />
          {error && <p style={{ color: 'var(--color-urgent, #ef4444)', fontSize: '0.82rem', margin: 0, fontWeight: 500 }}>{error}</p>}
          {done && <p style={{ color: 'var(--color-done, #10b981)', fontSize: '0.82rem', margin: 0, fontWeight: 600 }}>Password updated!</p>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
            <button type="button" onClick={onClose} style={{ padding: '10px 18px', borderRadius: '8px', background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)', cursor: 'pointer', fontWeight: 600 }}>Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary" style={{ padding: '10px 22px', borderRadius: '8px', background: '#9c1b2f', color: '#fff', border: 'none', cursor: saving ? 'not-allowed' : 'pointer', fontWeight: 700 }}>{saving ? 'Saving…' : 'Update Password'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
