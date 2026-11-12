import { useState } from 'react';
import { useData } from '../../context/DataContext';
import { isValidEmail } from '../../utils/helpers';
import { FormField } from './profileUi';

/**
 * The sign-in email in the profile edit form: read-only for members; an admin
 * can change it, through a Cloud Function that updates Auth and the member doc
 * together (email is the account's sign-in identity).
 *
 * @param {{ memberId: string, email: string, onChanged: (email: string) => void }} props
 */
export default function SignInEmailField({ memberId, email, onChanged }) {
  const { currentUser, changeMemberEmail } = useData();
  const isAdmin = !!currentUser?.isAdmin;
  const [editing, setEditing] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const save = async () => {
    setMsg('');
    const clean = (newEmail || '').trim();
    if (!isValidEmail(clean)) { setMsg('Please enter a valid email address.'); return; }
    setBusy(true);
    try {
      await changeMemberEmail(memberId, clean);
      onChanged(clean);
      setEditing(false);
      setMsg('Sign-in email updated.');
    } catch (err) {
      setMsg(err?.message || 'Could not change the email.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormField label="Email Address">
      {isAdmin && editing ? (
        <>
          <input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="new.email@example.com" className="form-input" style={{ margin: 0 }} autoFocus />
          <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
            <button type="button" onClick={save} disabled={busy}
              style={{ padding: '7px 14px', borderRadius: '8px', border: 'none', background: '#9c1b2f', color: '#fff', fontWeight: 700, fontSize: '0.8rem', cursor: busy ? 'not-allowed' : 'pointer' }}>
              {busy ? 'Saving…' : 'Save email'}
            </button>
            <button type="button" onClick={() => { setEditing(false); setMsg(''); }} disabled={busy}
              style={{ padding: '7px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <input type="email" value={email} readOnly title="Sign-in email" className="form-input"
          style={{ margin: 0, background: 'var(--bg-tertiary)', color: 'var(--text-muted)', cursor: 'not-allowed' }} />
      )}
      {msg && (
        <span style={{ fontSize: '0.72rem', color: msg.includes('updated') ? '#16a34a' : '#9c1b2f', marginTop: '4px', display: 'block', fontWeight: 600 }}>{msg}</span>
      )}
      {isAdmin && !editing ? (
        <button type="button" onClick={() => { setNewEmail(email || ''); setMsg(''); setEditing(true); }}
          style={{ background: 'none', border: 'none', padding: 0, marginTop: '4px', color: '#9c1b2f', fontWeight: 600, fontSize: '0.72rem', cursor: 'pointer' }}>
          Change sign-in email
        </button>
      ) : (!isAdmin && (
        <span style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '4px', display: 'block' }}>
          Sign-in email — contact an admin to change it.
        </span>
      ))}
    </FormField>
  );
}
