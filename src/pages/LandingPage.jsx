import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useActions } from '../context/DataContext';
import { Field } from '../components/ui';

export default function LandingPage() {
  const navigate = useNavigate();
  const { login, loginWithGoogle, resetPassword } = useActions();

  // The public landing/login page has its own light palette, so make sure a
  // dark-mode preference (saved while signed in) doesn't bleed onto it.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'light');
  }, []);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginNotice, setLoginNotice] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  // Set when Google was refused because this email has a password: the next
  // password sign-in links Google to the account.
  const [pendingGoogle, setPendingGoogle] = useState(null);

  const handleGoogle = async () => {
    setLoginError('');
    setLoginNotice('');
    setGoogleLoading(true);
    try {
      await loginWithGoogle();
      navigate('/app');
    } catch (err) {
      if (err?.quiet) return;
      if (err?.needsPassword) {
        setPendingGoogle(err.pendingGoogle || null);
        if (err.email) setLoginEmail(err.email);
        setLoginNotice(err.message);
        return;
      }
      setLoginError(err?.message || 'Google sign-in failed. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleLandingLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginNotice('');
    if (!loginEmail || !loginPassword) {
      setLoginError('Please enter email and password');
      return;
    }
    setLoginLoading(true);
    try {
      await login(loginEmail, loginPassword, pendingGoogle);
      navigate('/app');
    } catch (err) {
      console.error('Login error:', err);
      setLoginError(err.message || 'Invalid email or password. Please try again.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setLoginError('');
    setLoginNotice('');
    if (!loginEmail.trim()) {
      setLoginError('Enter your email above first, then click "Forgot password".');
      return;
    }
    setResetLoading(true);
    try {
      await resetPassword(loginEmail.trim());
      setLoginNotice(`If an account exists for ${loginEmail.trim()}, a password reset email has been sent.`);
    } catch (err) {
      console.error('Password reset error:', err);
      setLoginError(err.message || 'Failed to send password reset email. Please try again.');
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', padding: '24px' }}>
      <div className="landing-shell" style={{ maxWidth: '1080px', width: '100%', background: '#ffffff', borderRadius: '24px', boxShadow: '0 20px 60px rgba(0, 0, 0, 0.08)', border: '1px solid #e2e8f0', overflow: 'hidden', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))' }}>
        
        {/* Left Side: Brand Banner in Crimson Accent */}
        <div className="landing-hero" style={{ background: 'linear-gradient(135deg, #9c1b2f 0%, #7f1d1d 100%)', color: '#ffffff', padding: '56px 48px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', position: 'relative', overflow: 'hidden' }}>
          {/* Slow-drifting light orbs. Purely decorative and pointer-events:none,
              so they sit behind the copy without ever catching a click. */}
          <div className="su-orb-field" aria-hidden="true">
            <div className="su-orb su-orb-1" />
            <div className="su-orb su-orb-2" />
            <div className="su-orb su-orb-3" />
            <div className="su-orb su-orb-4" />
            <div className="su-orb su-orb-5" />
          </div>

          <div style={{ position: 'relative' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '40px' }}>
              <img src="/logo.png" alt="Logo" style={{ width: '48px', height: '48px', objectFit: 'contain', background: '#ffffff', padding: '6px', borderRadius: '12px' }} />
              <span style={{ fontSize: '1.4rem', fontWeight: 800, letterSpacing: '-0.02em', fontFamily: 'var(--font-heading)' }}>
                Student Union
              </span>
            </div>

            <h1 style={{ fontSize: '2.8rem', fontWeight: 800, lineHeight: 1.15, marginBottom: '20px', letterSpacing: '-0.03em', fontFamily: 'var(--font-heading)' }}>
              Your SU team, in one place
            </h1>
            <p style={{ fontSize: '1.05rem', color: 'rgba(255, 255, 255, 0.85)', lineHeight: 1.6, marginBottom: '40px' }}>
              See what's coming up, join projects and never miss a meeting — together with everyone on the Student Union team.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', borderTop: '1px solid rgba(255, 255, 255, 0.2)', paddingTop: '32px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', fontSize: '1rem', fontWeight: 600 }}>
                <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ffffff', flexShrink: 0 }} />
                <span>Meetings, events &amp; reminders — on Telegram too</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', fontSize: '1rem', fontWeight: 600 }}>
                <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ffffff', flexShrink: 0 }} />
                <span>Join projects and see who's working on what</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', fontSize: '1rem', fontWeight: 600 }}>
                <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ffffff', flexShrink: 0 }} />
                <span>Find and reach anyone on the team</span>
              </div>
            </div>
          </div>

          <div style={{ fontSize: '0.85rem', color: 'rgba(255, 255, 255, 0.6)', fontWeight: 500, marginTop: '48px', position: 'relative' }}>
            &copy; 2026 Student Union Dashboard. All rights reserved.
          </div>
        </div>

        {/* Right Side: Clean Login & Registration Card */}
        <div className="landing-signin" style={{ padding: '56px 48px', display: 'flex', flexDirection: 'column', justifyContent: 'center', background: '#ffffff' }}>
          <div style={{ width: '100%', maxWidth: '380px', margin: '0 auto' }}>
            <h2 style={{ fontSize: '2rem', fontWeight: 800, color: '#0f172a', marginBottom: '8px', letterSpacing: '-0.02em', fontFamily: 'var(--font-heading)' }}>
              Welcome back
            </h2>
            <p style={{ color: '#64748b', fontSize: '0.95rem', marginBottom: '32px' }}>
              Sign in with the email you registered with.
            </p>

            <button type="button" onClick={handleGoogle} disabled={googleLoading}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', padding: '14px 20px', borderRadius: '50px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontWeight: 700, fontSize: '0.95rem', cursor: googleLoading ? 'not-allowed' : 'pointer', opacity: googleLoading ? 0.7 : 1 }}>
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
                <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
              </svg>
              {googleLoading ? 'Opening Google…' : 'Continue with Google'}
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', margin: '20px 0', color: '#64748b', fontSize: '0.8rem', fontWeight: 600 }}>
              <span style={{ flex: 1, height: '1px', background: '#e2e8f0' }} />or with email<span style={{ flex: 1, height: '1px', background: '#e2e8f0' }} />
            </div>

            {/* Sign-in only. There is deliberately no signed-in branch here:
                App.jsx redirects '/' to '/app' whenever currentUser exists, so
                an authenticated visitor never reaches this page. */}
            <form className="landing-form" onSubmit={handleLandingLogin} style={{ display: 'flex', flexDirection: 'column', gap: '20px', textAlign: 'left' }}>
              <Field label="Email address" htmlFor="login-email">
                <input
                  id="login-email"
                  type="email"
                  className="form-input"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="member@university.edu"
                  required
                  style={{ width: '100%', padding: '14px 16px', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '0.95rem', background: '#f8fafc', outline: 'none' }}
                />
              </Field>

              <Field label="Password" htmlFor="login-password">
                <input
                  id="login-password"
                  type="password"
                  className="form-input"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  style={{ width: '100%', padding: '14px 16px', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '0.95rem', background: '#f8fafc', outline: 'none' }}
                />
              </Field>

              {loginError && (
                <div style={{ padding: '12px 16px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', borderRadius: '10px', fontSize: '0.85rem', fontWeight: 600 }}>
                  {loginError}
                </div>
              )}

              {loginNotice && (
                <div style={{ padding: '12px 16px', background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#047857', borderRadius: '10px', fontSize: '0.85rem', fontWeight: 600 }}>
                  {loginNotice}
                </div>
              )}

              <div style={{ textAlign: 'right' }}>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  disabled={resetLoading}
                  style={{ background: 'none', border: 'none', color: '#64748b', fontSize: '0.82rem', fontWeight: 600, cursor: resetLoading ? 'not-allowed' : 'pointer', textDecoration: 'underline', padding: 0 }}
                >
                  {resetLoading ? 'Sending...' : 'Forgot password?'}
                </button>
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                style={{
                  background: '#9c1b2f',
                  color: '#ffffff',
                  padding: '16px 24px',
                  borderRadius: '50px',
                  fontWeight: 700,
                  fontSize: '1rem',
                  border: 'none',
                  cursor: loginLoading ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: '0 6px 20px rgba(156, 27, 47, 0.3)',
                  marginTop: '4px',
                  transition: 'all 0.2s',
                  opacity: loginLoading ? 0.7 : 1
                }}
              >
                {loginLoading ? 'Signing in…' : 'Sign in'}
              </button>

              <div style={{ marginTop: '16px', paddingTop: '24px', borderTop: '1px solid #f1f5f9', textAlign: 'center' }}>
                <p style={{ fontSize: '0.88rem', color: '#64748b', marginBottom: '14px', fontWeight: 500 }}>
                  New to the SU team?
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/register')}
                  style={{
                    width: '100%',
                    background: '#ffffff',
                    color: '#9c1b2f',
                    padding: '14px 24px',
                    borderRadius: '50px',
                    fontWeight: 700,
                    fontSize: '0.95rem',
                    border: '2px solid #9c1b2f',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    transition: 'all 0.2s'
                  }}
                >
                  Join the team
                </button>
              </div>
            </form>
            <p style={{ marginTop: '20px', textAlign: 'center', fontSize: '0.82rem' }}>
              <Link to="/privacy" style={{ color: '#475569' }}>Privacy</Link>
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}
