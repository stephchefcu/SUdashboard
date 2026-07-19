import { useState, useEffect, useLayoutEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { getInitials } from '../utils/helpers';
import WelcomeOverlay, { takeWelcomeSlot } from '../components/WelcomeOverlay';

export default function LandingPage() {
  const navigate = useNavigate();
  const { currentUser, login, logout, resetPassword } = useData();

  // The public landing/login page has its own light palette, so make sure a
  // dark-mode preference (saved while signed in) doesn't bleed onto it.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'light');
  }, []);

  // The WELCOME splash greets every visitor on arrival — this is the site's
  // front door, so it fires here rather than behind the login.
  //
  // useLayoutEffect, NOT useEffect: a passive effect runs AFTER the browser
  // paints, so the landing page was guaranteed to flash on screen for a frame
  // before the splash appeared over it. Layout effects are flushed before paint,
  // so the state update lands in the same commit the user first sees.
  const [showWelcome, setShowWelcome] = useState(false);
  useLayoutEffect(() => {
    if (takeWelcomeSlot()) setShowWelcome(true);
  }, []);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginNotice, setLoginNotice] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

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
      await login(loginEmail, loginPassword);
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
    try {
      await resetPassword(loginEmail.trim());
    } catch (err) {
      console.error('Password reset error:', err);
    }
    setLoginNotice(`If an account exists for ${loginEmail.trim()}, a password reset email has been sent.`);
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', padding: '24px' }}>
      {showWelcome && (
        <WelcomeOverlay
          name={currentUser?.name}
          onDone={() => setShowWelcome(false)}
        />
      )}
      <div style={{ maxWidth: '1080px', width: '100%', background: '#ffffff', borderRadius: '24px', boxShadow: '0 20px 60px rgba(0, 0, 0, 0.08)', border: '1px solid #e2e8f0', overflow: 'hidden', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))' }}>
        
        {/* Left Side: Brand Banner in Crimson Accent */}
        <div style={{ background: 'linear-gradient(135deg, #9c1b2f 0%, #7f1d1d 100%)', color: '#ffffff', padding: '56px 48px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', position: 'relative', overflow: 'hidden' }}>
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
              Leadership &amp; Campus Portal
            </h1>
            <p style={{ fontSize: '1.05rem', color: 'rgba(255, 255, 255, 0.85)', lineHeight: 1.6, marginBottom: '40px' }}>
              Welcome to the centralized executive workspace. Access member directories, manage initiatives, and collaborate seamlessly across departments.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', borderTop: '1px solid rgba(255, 255, 255, 0.2)', paddingTop: '32px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', fontSize: '1rem', fontWeight: 600 }}>
                <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ffffff', flexShrink: 0 }} />
                <span>Exclusive executive and officer directory</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', fontSize: '1rem', fontWeight: 600 }}>
                <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ffffff', flexShrink: 0 }} />
                <span>Centralized campus event management</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', fontSize: '1rem', fontWeight: 600 }}>
                <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ffffff', flexShrink: 0 }} />
                <span>Real-time initiative tracking and reporting</span>
              </div>
            </div>
          </div>

          <div style={{ fontSize: '0.85rem', color: 'rgba(255, 255, 255, 0.6)', fontWeight: 500, marginTop: '48px', position: 'relative' }}>
            &copy; 2026 Student Union Dashboard. All rights reserved.
          </div>
        </div>

        {/* Right Side: Clean Login & Registration Card */}
        <div style={{ padding: '56px 48px', display: 'flex', flexDirection: 'column', justifyContent: 'center', background: '#ffffff' }}>
          <div style={{ width: '100%', maxWidth: '380px', margin: '0 auto' }}>
            <h2 style={{ fontSize: '2rem', fontWeight: 800, color: '#0f172a', marginBottom: '8px', letterSpacing: '-0.02em', fontFamily: 'var(--font-heading)' }}>
              Workspace Access
            </h2>
            <p style={{ color: '#64748b', fontSize: '0.95rem', marginBottom: '32px' }}>
              Sign in to your portal or register a new member account
            </p>

            {currentUser ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', textAlign: 'center', padding: '24px', background: '#f8fafc', borderRadius: '16px', border: '1px solid #e2e8f0' }}>
                <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'linear-gradient(135deg, #9c1b2f 0%, #7f1d1d 100%)', color: '#fff', fontSize: '1.4rem', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto', boxShadow: '0 4px 12px rgba(156,27,47,0.25)' }}>
                  {getInitials(currentUser.name || 'Member')}
                </div>
                <div>
                  <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>Welcome back, {currentUser.name}!</h3>
                  <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '4px 0 0' }}>{currentUser.role || 'Team Member'}</p>
                </div>
                <button
                  onClick={() => navigate('/app')}
                  style={{
                    background: '#9c1b2f',
                    color: '#ffffff',
                    padding: '16px 24px',
                    borderRadius: '50px',
                    fontWeight: 700,
                    fontSize: '1rem',
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    boxShadow: '0 6px 20px rgba(156, 27, 47, 0.3)',
                    transition: 'all 0.2s',
                    marginTop: '8px'
                  }}
                >
                  Go to Workspace &rarr;
                </button>
                <button
                  onClick={() => logout()}
                  style={{
                    background: 'transparent',
                    color: '#64748b',
                    padding: '8px',
                    border: 'none',
                    fontWeight: 600,
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                    textDecoration: 'underline'
                  }}
                >
                  Log Out
                </button>
              </div>
            ) : (
              <form onSubmit={handleLandingLogin} style={{ display: 'flex', flexDirection: 'column', gap: '20px', textAlign: 'left' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '6px', display: 'block' }}>Email Address</label>
                  <input
                    type="email"
                    className="form-input"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="member@university.edu"
                    required
                    style={{ width: '100%', padding: '14px 16px', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '0.95rem', background: '#f8fafc', outline: 'none' }}
                  />
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: '6px', display: 'block' }}>Password</label>
                  <input
                    type="password"
                    className="form-input"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    style={{ width: '100%', padding: '14px 16px', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '0.95rem', background: '#f8fafc', outline: 'none' }}
                  />
                </div>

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
                    style={{ background: 'none', border: 'none', color: '#64748b', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', padding: 0 }}
                  >
                    Forgot password?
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
                  {loginLoading ? 'Signing in...' : 'Sign In to Workspace'}
                </button>

                <div style={{ marginTop: '16px', paddingTop: '24px', borderTop: '1px solid #f1f5f9', textAlign: 'center' }}>
                  <p style={{ fontSize: '0.88rem', color: '#64748b', marginBottom: '14px', fontWeight: 500 }}>
                    Don't have a member account?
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
                    Register as Member
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
