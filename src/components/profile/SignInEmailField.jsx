import { useState } from 'react';
import { useSession, useActions } from '../../context/DataContext';
import { isValidEmail } from '../../utils/helpers';
import { Field } from '../ui';

/**
 * The sign-in email in the profile edit form: read-only for members; an admin
 * can change it, through a Cloud Function that updates Auth and the member doc
 * together (email is the account's sign-in identity).
 *
 * @param {{ memberId: string, email: string, onChanged: (email: string) => void }} props
 */
export default function SignInEmailField({ memberId, email, onChanged }) {
  const { currentUser } = useSession();
  const { changeMemberEmail } = useActions();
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
    <Field label="Sign-in email"
      hint={msg ? <span style={{ color: msg.includes('updated') ? 'var(--success)' : 'var(--danger)', fontWeight: 600 }}>{msg}</span>
        : isAdmin ? undefined : 'Contact an admin to change it.'}>
      <div className="ui-picker-tools">
        {isAdmin && editing ? (
          <>
            <input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="new.email@example.com" className="form-input" autoFocus />
            <button type="button" className="btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save email'}</button>
            <button type="button" className="btn-secondary" onClick={() => { setEditing(false); setMsg(''); }} disabled={busy}>Cancel</button>
          </>
        ) : (
          <>
            <input type="email" value={email} readOnly disabled title="Sign-in email" className="form-input" />
            {isAdmin && <button type="button" className="btn-secondary" onClick={() => { setNewEmail(email || ''); setMsg(''); setEditing(true); }}>Change</button>}
          </>
        )}
      </div>
    </Field>
  );
}
