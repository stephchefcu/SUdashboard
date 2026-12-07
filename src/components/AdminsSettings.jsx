import { useCallback, useEffect, useMemo, useState } from 'react';
import { LuShield, LuCopy, LuPlus } from 'react-icons/lu';
import { useSession, usePeople, useActions } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { CardHeader, Avatar, Badge, Field } from './ui';

/**
 * Settings → Admins: who really holds admin rights (read from the accounts'
 * claims by the adminRoster function — not the member docs' isAdmin mirror).
 * Only the owner (OWNER_UIDS on the server) can add or remove admins; other
 * admins see the list. The functions enforce this; the buttons just follow it.
 */
export default function AdminsSettings() {
  const { currentUser } = useSession();
  const { members = [] } = usePeople();
  const { fetchAdminRoster, promoteToAdmin, removeAdmin } = useActions();
  const { notify, confirm } = useNotify();
  const [roster, setRoster] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [pick, setPick] = useState('');

  const load = useCallback(async () => {
    try { setRoster(await fetchAdminRoster()); setError(''); } catch (err) { setError(err?.message || 'Could not load the admins.'); }
  }, [fetchAdminRoster]);
  useEffect(() => { load(); }, [load]);

  const isOwner = !!roster?.isOwner;
  const adminIds = useMemo(() => new Set((roster?.admins || []).map((a) => a.uid)), [roster]);
  const candidates = useMemo(() => members
    .filter((m) => m && m.id && (m.status || '') !== 'archived' && String(m.name || '').trim() && !adminIds.has(m.uid || m.id))
    .sort((a, b) => String(a.name).localeCompare(String(b.name))), [members, adminIds]);

  const add = async () => {
    const m = candidates.find((x) => x.id === pick);
    if (!m) return;
    if (!(await confirm({ title: `Make ${m.name} an admin?`, message: 'They can approve and remove members, read every profile, and manage everything. You can remove it again here.', confirmText: 'Make admin' }))) return;
    setBusy('add');
    try { await promoteToAdmin(m); setPick(''); await load(); } finally { setBusy(''); }
  };
  const remove = async (a) => {
    if (!(await confirm({ title: `Remove ${a.name || 'this person'} as admin?`, message: 'They stay a member. The app updates at once; the database follows within the hour.', confirmText: 'Remove admin', tone: 'danger' }))) return;
    setBusy(a.uid);
    try { await removeAdmin({ uid: a.uid, name: a.name }); await load(); } catch (err) { notify(err?.message || 'Could not remove them.', 'error'); } finally { setBusy(''); }
  };
  const copyId = async () => {
    try { await navigator.clipboard.writeText(currentUser?.id || ''); notify('Account ID copied.', 'success'); } catch { window.prompt('Your account ID:', currentUser?.id || ''); }
  };

  return (
    <div className="ui-card ui-card-lg" style={{ display: 'flex', flexDirection: 'column' }}>
      <CardHeader icon={LuShield} subtitle={isOwner ? 'Only you can add or remove admins' : 'Only the owner can add or remove admins'}>Admins</CardHeader>

      {error && <div className="ui-notice">{error}</div>}
      {!roster && !error && <div className="ui-empty">Loading…</div>}

      {roster && !roster.ownerConfigured && (
        <div className="ui-notice" style={{ marginBottom: '12px', lineHeight: 1.5 }}>
          No owner is set up yet, so nobody can add or remove admins. To make yourself the owner, add this line to the
          <strong> FUNCTIONS_ENV</strong> secret in GitHub, then run the deploy with “deploy_backend” ticked:
          <code style={{ display: 'block', marginTop: '6px', overflowWrap: 'anywhere' }}>OWNER_UIDS={currentUser?.id}</code>
        </div>
      )}

      {(roster?.admins || []).map((a) => (
        <div key={a.uid} className="ui-row">
          <Avatar member={{ name: a.name || a.email, avatar: a.avatar }} size={32} />
          <div className="ui-row-main">
            <span className="ui-row-title">{a.name || a.email || a.uid}</span>
            <span className="ui-row-sub">{[a.department, a.email].filter(Boolean).join(' · ')}</span>
          </div>
          <span style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {a.isOwner && <Badge tone="accent">Owner</Badge>}
            {a.uid === currentUser?.id && <Badge>You</Badge>}
            {(a.disabled || a.archived) && <Badge tone="warning">{a.archived ? 'Archived' : 'Disabled'}</Badge>}
            {!a.hasMemberDoc && <Badge tone="info" title="Has admin rights but no member profile">No profile</Badge>}
            {isOwner && !a.isOwner && a.uid !== currentUser?.id && (
              <button type="button" className="btn-secondary ui-btn-sm" disabled={busy === a.uid} onClick={() => remove(a)}>
                {busy === a.uid ? 'Removing…' : 'Remove'}
              </button>
            )}
          </span>
        </div>
      ))}

      {isOwner && (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end', marginTop: '14px', flexWrap: 'wrap' }}>
          <Field label="Add an admin" style={{ flex: '1 1 200px' }}>
            <select className="form-select" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Choose a member…</option>
              {candidates.map((m) => <option key={m.id} value={m.id}>{m.name}{m.department ? ` · ${m.department}` : ''}</option>)}
            </select>
          </Field>
          <button type="button" className="btn-primary" disabled={!pick || busy === 'add'} onClick={add}><LuPlus aria-hidden="true" /> Make admin</button>
        </div>
      )}

      <button type="button" className="ui-link" onClick={copyId} style={{ alignSelf: 'flex-start', marginTop: '14px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
        <LuCopy aria-hidden="true" /> Copy my account ID
      </button>
    </div>
  );
}
