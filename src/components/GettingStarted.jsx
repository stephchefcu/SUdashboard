import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuCircleCheck, LuCircle, LuX } from 'react-icons/lu';
import { useData } from '../context/DataContext';
import { gettingStartedSteps } from '../utils/gettingStarted';

// One checklist instead of separate "complete your profile" and "connect
// Telegram" banners. Steps tick themselves off; it disappears when all four are
// done, or for good when hidden (a per-member UI preference — not PII).
const HIDE_KEY = (id) => `gettingStartedHidden:${id}`;

export default function GettingStarted() {
  const { currentUser, projects = [], kudos = [], connectTelegram } = useData();
  const navigate = useNavigate();
  const steps = useMemo(() => gettingStartedSteps(currentUser, { projects, kudos }), [currentUser, projects, kudos]);
  const storedHidden = useMemo(() => {
    if (!currentUser?.id) return false;
    try { return localStorage.getItem(HIDE_KEY(currentUser.id)) === '1'; } catch { return false; }
  }, [currentUser?.id]);
  const [hidden, setHidden] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const done = steps.filter((s) => s.done).length;
  if (!currentUser?.id || storedHidden || hidden || done === steps.length) return null;

  const hide = () => {
    try { localStorage.setItem(HIDE_KEY(currentUser.id), '1'); } catch { /* private mode */ }
    setHidden(true);
  };
  const connect = async () => {
    // Open the tab first, synchronously, so phone browsers don't block it as a pop-up.
    const tab = window.open('', '_blank');
    setBusy(true);
    setMsg('');
    try {
      const url = await connectTelegram();
      if (tab) { tab.opener = null; tab.location.href = url; } else window.location.href = url;
      setMsg('Tap START in the Telegram chat to finish. This ticks itself off.');
    } catch (err) {
      if (tab) tab.close();
      setMsg(err?.message || 'Could not start Telegram linking.');
    } finally {
      setBusy(false);
    }
  };
  const go = {
    profile: () => navigate('/app/profile'),
    telegram: connect,
    project: () => navigate('/app/projects?scope=all'),
    thanks: () => navigate('/app/team'),
  };
  const cta = { profile: 'Edit profile', telegram: busy ? 'Opening…' : 'Connect', project: 'Browse', thanks: 'Find someone' };

  return (
    <div role="region" aria-label="Getting started"
      style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '14px', padding: '18px', marginBottom: 'var(--space-lg)', position: 'relative' }}>
      <button type="button" onClick={hide} aria-label="Hide getting started" title="Hide"
        style={{ position: 'absolute', top: '10px', right: '10px', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '6px' }}>
        <LuX />
      </button>
      <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', paddingRight: '28px' }}>👋 Getting started</div>
      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>{done} of {steps.length} done</div>
      <div style={{ height: '6px', background: 'var(--bg-tertiary)', borderRadius: '999px', margin: '10px 0 6px', overflow: 'hidden' }}>
        <div style={{ width: `${(done / steps.length) * 100}%`, height: '100%', background: 'var(--accent-start)', borderRadius: '999px', transition: 'width 0.3s' }} />
      </div>
      {steps.map((s) => (
        <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 0', borderTop: '1px solid var(--border-subtle)' }}>
          <span style={{ color: s.done ? 'var(--accent-start)' : 'var(--text-muted)', fontSize: '1.2rem', display: 'flex', flexShrink: 0 }}>
            {s.done ? <LuCircleCheck /> : <LuCircle />}
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: '0.9rem', fontWeight: 650, color: s.done ? 'var(--text-muted)' : 'var(--text-primary)', textDecoration: s.done ? 'line-through' : 'none' }}>{s.label}</span>
            {!s.done && <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '1px' }}>{s.key === 'telegram' && msg ? msg : s.hint}</span>}
          </span>
          {!s.done && (
            <button type="button" className="btn-secondary" onClick={go[s.key]} disabled={s.key === 'telegram' && busy}
              style={{ flexShrink: 0, padding: '7px 14px', fontSize: '0.8rem', whiteSpace: 'nowrap', minHeight: '36px' }}>
              {cta[s.key]}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
