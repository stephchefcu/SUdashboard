import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuUserRound, LuX } from 'react-icons/lu';
import { useData } from '../context/DataContext';
import { profileCompletion } from '../utils/helpers';

// Registration only asks for the essentials, so new members start with a bare
// profile. This asks them — once they're in and settled — to fill in the rest,
// so teammates can see who they are. It waits until Telegram is linked, so a
// member never gets two nudges at once and the more important one comes first.
// Dismissing snoozes it for two weeks (per user), like TelegramNudge.
const SNOOZE_KEY = (id) => `profileNudgeSnooze:${id}`;
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

export default function ProfileNudge() {
  const { currentUser } = useData();
  const navigate = useNavigate();
  const { percent, missing } = useMemo(() => profileCompletion(currentUser), [currentUser]);

  const snoozed = useMemo(() => {
    if (!currentUser?.id) return false;
    try { return Date.now() < Number(localStorage.getItem(SNOOZE_KEY(currentUser.id)) || 0); }
    catch { return false; }
  }, [currentUser?.id]);
  const [dismissedThisSession, setDismissedThisSession] = useState(false);

  if (!currentUser || !currentUser.telegramChatId || percent >= 100 || snoozed || dismissedThisSession) return null;

  const snooze = () => {
    try { localStorage.setItem(SNOOZE_KEY(currentUser.id), String(Date.now() + SNOOZE_MS)); } catch { /* ignore */ }
    setDismissedThisSession(true);
  };
  const asks = missing.slice(0, 3);
  const askText = asks.length > 1 ? `${asks.slice(0, -1).join(', ')} and ${asks[asks.length - 1]}` : asks[0];

  return (
    <div role="region" aria-label="Complete your profile"
      style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '16px 18px', marginBottom: 'var(--space-lg)', position: 'relative' }}>
      <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(156,27,47,0.08)', color: 'var(--accent-start)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: '1.1rem' }}>
        <LuUserRound />
      </div>
      <div style={{ flex: '1 1 220px', minWidth: 0, paddingRight: '24px' }}>
        <div style={{ fontSize: '0.9rem', fontWeight: 650, color: 'var(--text-primary)' }}>Your profile is {percent}% complete</div>
        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>Add {askText} so teammates know who you are.</div>
        <div style={{ height: '6px', background: 'var(--bg-tertiary)', borderRadius: '999px', marginTop: '8px', overflow: 'hidden' }}>
          <div style={{ width: `${percent}%`, height: '100%', background: 'var(--accent-start)', borderRadius: '999px' }} />
        </div>
      </div>
      <button type="button" className="btn-primary" onClick={() => navigate('/app/profile')} style={{ padding: '8px 16px', fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
        Complete my profile
      </button>
      <button type="button" onClick={snooze} title="Remind me later" aria-label="Dismiss"
        style={{ position: 'absolute', top: '8px', right: '8px', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px' }}>
        <LuX />
      </button>
    </div>
  );
}
