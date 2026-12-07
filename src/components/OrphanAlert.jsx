import { useState, useEffect, useMemo } from 'react';
import { LuTriangleAlert } from 'react-icons/lu';
import { useSession, usePeople, useActions } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { activeOrphanAlerts } from '../utils/orphanAlerts';

// Admin-only banner for approved accounts with no member doc (detected by
// syncDirectory). Such an account has full PII access yet appears nowhere else
// in the app, so it can't be archived from Team — this is the one place to see
// and revoke it. Revoking goes through deleteMember, which handles a missing doc
// and revokes claims + disables the Auth account before deleting anything.
export default function OrphanAlert() {
  const { currentUser } = useSession();
  const { members = [] } = usePeople();
  const { subscribeOrphanAlerts, deleteMember } = useActions();
  const { notify, confirm } = useNotify();
  const isAdmin = currentUser?.isAdmin === true;

  const [entries, setEntries] = useState([]);
  const [resolved, setResolved] = useState(() => new Set());
  const [busyUid, setBusyUid] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isAdmin || !subscribeOrphanAlerts) return;
    const unsub = subscribeOrphanAlerts(setEntries);
    return () => unsub && unsub();
  }, [isAdmin, subscribeOrphanAlerts]);

  // Re-evaluate the freshness window even when no snapshot arrives, so an alert
  // that syncDirectory stopped re-stamping (fixed elsewhere) goes away by itself.
  useEffect(() => {
    if (!isAdmin) return;
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [isAdmin]);

  const alerts = useMemo(() => {
    const hide = new Set(resolved);
    members.forEach((m) => m?.id && hide.add(m.id));
    return activeOrphanAlerts(entries, hide, now);
  }, [entries, members, resolved, now]);

  if (!isAdmin || alerts.length === 0) return null;

  const revoke = async (a) => {
    const label = a.name || a.uid;
    const ok = await confirm({
      title: `Revoke access for ${label}?`,
      message: 'This disables and deletes their sign-in account and removes their application. It cannot be undone — they would have to register again.',
      confirmText: 'Revoke & delete',
      tone: 'danger',
    });
    if (!ok) return;
    setBusyUid(a.uid);
    try {
      if (await deleteMember({ id: a.uid, name: a.name })) {
        setResolved((prev) => new Set(prev).add(a.uid));
        notify(`Access revoked for ${label}.`, 'success');
      }
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div role="alert" style={{ border: '1px solid var(--color-urgent)', background: 'var(--bg-card)', borderRadius: 'var(--radius-card)', padding: '14px 16px', marginBottom: '20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-urgent)', fontWeight: 700, fontSize: '0.9rem', marginBottom: '6px' }}>
        <LuTriangleAlert style={{ flexShrink: 0 }} />
        {alerts.length === 1 ? 'An approved account has no member profile' : `${alerts.length} approved accounts have no member profile`}
      </div>
      <p style={{ margin: '0 0 10px', fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
        These accounts can still sign in and read member data, but don&apos;t appear on the Team page. This happens when a member
        profile is removed directly in the database instead of through Delete. Restore the profile in the Firebase console if it was
        removed by mistake; otherwise revoke access here.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {alerts.map((a) => (
          <div key={a.uid} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', padding: '8px 10px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)' }}>
            <div style={{ minWidth: 0 }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>{a.name || 'Unknown name'}</span>
              {a.details?.includes('(ADMIN)') && (
                <span style={{ marginLeft: '8px', fontSize: '0.7rem', fontWeight: 700, color: 'var(--color-urgent)' }}>ADMIN</span>
              )}
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', wordBreak: 'break-all' }}>{a.uid}</div>
            </div>
            <button
              type="button"
              onClick={() => revoke(a)}
              disabled={busyUid === a.uid || a.uid === currentUser?.id}
              title={a.uid === currentUser?.id ? 'You cannot revoke your own account' : 'Revoke access and delete the account'}
              style={{ background: 'var(--danger-solid)', color: '#fff', border: 'none', borderRadius: 'var(--radius-sm)', padding: '6px 12px', fontWeight: 600, fontSize: '0.78rem', cursor: busyUid === a.uid ? 'not-allowed' : 'pointer', opacity: busyUid === a.uid ? 0.6 : 1 }}
            >
              {busyUid === a.uid ? 'Revoking…' : 'Revoke access'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
