import { Fragment, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuCircleCheck, LuCircle, LuX, LuRocket } from 'react-icons/lu';
import { Card, SectionTitle } from './ui';
import { useSession, useWork, useActions } from '../context/DataContext';
import { gettingStartedSteps } from '../utils/gettingStarted';
import TelegramReminder from './TelegramReminder';

// One checklist instead of separate "complete your profile" and "connect
// Telegram" banners. Steps tick themselves off; it disappears when all four are
// done, or for good when hidden (a per-member UI preference — not PII).
const HIDE_KEY = (id) => `gettingStartedHidden:${id}`;

export default function GettingStarted() {
  const { currentUser } = useSession();
  const { projects = [], kudos = [] } = useWork();
  const { connectTelegram } = useActions();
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
    <Card variant="quiet" role="region" aria-label="Getting started" style={{ position: 'relative' }}>
      <button type="button" onClick={hide} aria-label="Hide getting started" title="Hide" className="modal-close"
        style={{ position: 'absolute', top: '12px', right: '12px' }}>
        <LuX />
      </button>
      <SectionTitle icon={LuRocket} count={`${done} of ${steps.length}`} style={{ paddingRight: '32px' }}>Getting started</SectionTitle>
      <div style={{ height: '6px', background: 'var(--bg-tertiary)', borderRadius: 'var(--radius-full)', margin: '0 0 6px', overflow: 'hidden' }}>
        <div style={{ width: `${(done / steps.length) * 100}%`, height: '100%', background: 'var(--accent-start)', borderRadius: 'var(--radius-full)', transition: 'width 0.3s' }} />
      </div>
      {steps.map((s) => (
        <Fragment key={s.key}>
        <div className="ui-row">
          <span style={{ color: s.done ? 'var(--success)' : 'var(--text-muted)', fontSize: '1.2rem', display: 'flex', flexShrink: 0 }}>
            {s.done ? <LuCircleCheck /> : <LuCircle />}
          </span>
          <span className="ui-row-main">
            <span className="ui-row-title" style={s.done ? { color: 'var(--text-muted)', textDecoration: 'line-through', fontWeight: 500 } : undefined}>{s.label}</span>
            {!s.done && <span className="ui-row-sub" style={{ whiteSpace: 'normal' }}>{s.key === 'telegram' && msg ? msg : s.hint}</span>}
          </span>
          {!s.done && (
            <button type="button" className="btn-secondary" onClick={go[s.key]} disabled={s.key === 'telegram' && busy}
              style={{ flexShrink: 0, padding: '7px 14px', fontSize: '0.8rem', whiteSpace: 'nowrap', minHeight: '36px' }}>
              {cta[s.key]}
            </button>
          )}
        </div>
        {s.key === 'telegram' && !s.done && <TelegramReminder compact />}
        </Fragment>
      ))}
    </Card>
  );
}
