import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSession } from '../context/DataContext';
import { signInWithTelegram } from '../firebase/auth';

const SDK = 'https://telegram.org/js/telegram-web-app.js';

/** Telegram's Mini App script (only inside Telegram; it's a no-op elsewhere). */
function loadTelegramSdk() {
  if (window.Telegram?.WebApp) return Promise.resolve(window.Telegram.WebApp);
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = SDK;
    s.async = true;
    s.onload = () => resolve(window.Telegram?.WebApp || null);
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
}

/** Only in-app pages: `?to=` comes from the bot's button but is still a URL param. */
const safeTarget = (to) => (typeof to === 'string' && /^\/app(?:[/?]|$)/.test(to) && !to.includes('//') ? to : '/app');

/**
 * /tg — where the bot's "📱 Open dashboard" button lands (a Telegram Mini App).
 * Signs the member in from Telegram's signed initData (telegramSignIn), then
 * opens the dashboard. Anything that goes wrong falls back to the normal
 * sign-in page, so this can never lock anyone out.
 */
export default function TelegramEntry() {
  const { currentUser } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const to = safeTarget(params.get('to'));
  const [error, setError] = useState('');
  const started = useRef(false);

  // Signed in (already, or just now): go to the page.
  useEffect(() => {
    if (currentUser) navigate(to, { replace: true });
  }, [currentUser, navigate, to]);

  useEffect(() => {
    if (started.current || currentUser) return;
    started.current = true;
    (async () => {
      const app = await loadTelegramSdk();
      try { app?.ready(); app?.expand(); } catch { /* not inside Telegram */ }
      if (!app?.initData) {
        navigate('/', { replace: true });
        return;
      }
      try {
        await signInWithTelegram(app.initData);
      } catch (err) {
        setError(err?.message || 'Could not sign you in from Telegram.');
      }
    })();
  }, [currentUser, navigate]);

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '24px', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
      <div style={{ textAlign: 'center', maxWidth: 360 }}>
        {error ? (
          <>
            <p className="ui-item-title" style={{ marginBottom: 8 }}>Couldn’t sign you in here</p>
            <p className="ui-card-subtitle" style={{ marginBottom: 16 }}>{error}</p>
            <button type="button" className="btn-primary" onClick={() => navigate('/', { replace: true })}>Sign in with email</button>
          </>
        ) : (
          <p className="ui-card-subtitle" data-testid="tg-signing-in">Signing you in…</p>
        )}
      </div>
    </div>
  );
}
