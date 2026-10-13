import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { LuActivity, LuRefreshCw, LuSend, LuLink } from 'react-icons/lu';
import { useData } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';

// Analytics → Member activity (admins only). Who actually uses the dashboard,
// who never came back after signing up, and who can be reached on Telegram —
// least active first, with a one-click way to bring each person back:
//   - Telegram linked   -> "Nudge" sends a friendly "we miss you" DM.
//   - not linked        -> "Copy Telegram link" (the admin link generator) to
//                          paste to them in the union's Telegram group.
// "Last active" is when they last had the app open (Auth lastRefreshTime, via
// the memberActivity Cloud Function) — not the console's last password entry.

const INACTIVE_DAYS = 14;

const ago = (days) => (days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`);

function Stat({ label, value, sub, tone }) {
  return (
    <div style={{ flex: '1 1 140px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '12px 14px' }}>
      <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>{label}</div>
      <div style={{ fontSize: '1.4rem', fontWeight: 800, color: tone || 'var(--text-primary)', marginTop: '2px' }}>{value}</div>
      {sub && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{sub}</div>}
    </div>
  );
}

export default function MemberActivityPanel() {
  const { getMemberActivity, nudgeMember, adminTelegramLink } = useData();
  const { notify, confirm } = useNotify();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [onlyInactive, setOnlyInactive] = useState(true);
  const [busyUid, setBusyUid] = useState(null);
  const [nudged, setNudged] = useState({}); // uid -> true, this session

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await getMemberActivity());
    } catch (err) {
      setError(err?.message || 'Could not load member activity.');
    } finally {
      setLoading(false);
    }
  }, [getMemberActivity]);

  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    const list = [...(data?.rows || [])].sort((a, b) => a.lastActive - b.lastActive); // least active first
    return onlyInactive ? list.filter((r) => r.daysSinceActive >= INACTIVE_DAYS) : list;
  }, [data, onlyInactive]);

  const handleNudge = async (r) => {
    const ok = await confirm({
      title: `Nudge ${r.name}?`,
      message: `They'll get a short, friendly Telegram message saying what's new, with a link to the dashboard.`,
      confirmText: 'Send nudge',
    });
    if (!ok) return;
    setBusyUid(r.uid);
    try {
      const sent = await nudgeMember(r.uid, r.name);
      if (sent > 0) {
        setNudged((n) => ({ ...n, [r.uid]: true }));
        notify(`Nudge sent to ${r.name}.`, 'success');
      } else {
        notify(`Couldn't reach ${r.name} on Telegram — they may have unlinked it.`, 'error');
      }
    } catch (err) {
      notify(err?.message || 'Could not send the nudge.', 'error');
    } finally {
      setBusyUid(null);
    }
  };

  const handleCopyLink = async (r) => {
    setBusyUid(r.uid);
    try {
      const { url } = await adminTelegramLink(r.uid);
      try {
        await navigator.clipboard.writeText(url);
        notify(`Link copied — send it to ${r.name} (e.g. in the union's Telegram group). It works once, for 7 days.`, 'success');
      } catch {
        window.prompt(`Copy this link and send it to ${r.name}:`, url);
      }
    } catch (err) {
      notify(err?.message || 'Could not create a Telegram link.', 'error');
    } finally {
      setBusyUid(null);
    }
  };

  const t = data?.totals;
  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '14px', padding: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <LuActivity style={{ color: 'var(--accent-start)' }} /> Member activity
        </h3>
        <button type="button" onClick={load} disabled={loading} className="btn-manage-depts" style={{ padding: '6px 12px' }}>
          <LuRefreshCw size={14} /> {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {error ? (
        <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', padding: '8px 0' }}>{error}</div>
      ) : !data ? (
        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', padding: '8px 0' }}>Loading member activity…</div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px' }}>
            <Stat label="Members" value={t.members} />
            <Stat label="Active this week" value={t.active7} sub={t.members ? `${Math.round((t.active7 / t.members) * 100)}%` : ''} />
            <Stat label="Active this month" value={t.active30} sub={t.members ? `${Math.round((t.active30 / t.members) * 100)}%` : ''} />
            <Stat label="Never came back" value={t.neverReturned} sub="after signing up" tone={t.neverReturned ? '#b45309' : undefined} />
            <Stat label="Telegram linked" value={`${t.telegramLinked}/${t.members}`} sub="reachable by the bot" />
          </div>

          <div className="view-toggle" style={{ display: 'inline-flex', marginBottom: '10px' }}>
            <button className={`view-toggle-btn ${onlyInactive ? 'active' : ''}`} onClick={() => setOnlyInactive(true)}>Inactive {INACTIVE_DAYS}+ days</button>
            <button className={`view-toggle-btn ${!onlyInactive ? 'active' : ''}`} onClick={() => setOnlyInactive(false)}>Everyone</button>
          </div>

          {rows.length === 0 ? (
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', padding: '10px 0' }}>
              {onlyInactive ? `Everyone has used the dashboard in the last ${INACTIVE_DAYS} days. 🎉` : 'No members yet.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {rows.map((r) => (
                <div key={r.uid} style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', padding: '10px 0', borderBottom: '1px solid var(--border-subtle)' }}>
                  <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                    <Link to={`/app/team/${r.uid}`} style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)', textDecoration: 'none' }}>{r.name}</Link>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                      {r.department} · last active {ago(r.daysSinceActive)}
                      {r.neverReturned && <span style={{ color: '#b45309', fontWeight: 600 }}> · never came back after signing up</span>}
                    </div>
                  </div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 600, color: r.telegram ? 'var(--text-secondary)' : 'var(--text-muted)' }}>
                    {r.telegram ? 'Telegram ✓' : 'No Telegram'}
                  </span>
                  {r.telegram ? (
                    <button type="button" className="btn-primary" disabled={busyUid === r.uid || nudged[r.uid]} onClick={() => handleNudge(r)} style={{ padding: '6px 14px', fontSize: '0.78rem' }}>
                      <LuSend size={13} /> {nudged[r.uid] ? 'Nudged' : busyUid === r.uid ? 'Sending…' : 'Nudge'}
                    </button>
                  ) : (
                    <button type="button" className="btn-manage-depts" disabled={busyUid === r.uid} onClick={() => handleCopyLink(r)} style={{ padding: '6px 12px', fontSize: '0.78rem' }}>
                      <LuLink size={13} /> {busyUid === r.uid ? 'Creating…' : 'Copy Telegram link'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
