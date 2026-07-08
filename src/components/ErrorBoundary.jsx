import { Component } from 'react';

/**
 * Top-level error boundary. Catches render/lifecycle errors anywhere in the
 * tree so a single bad component can't white-screen the whole app.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('Uncaught UI error:', error, info);
    // Report to Sentry only if it's configured; loaded lazily so the SDK isn't
    // in the initial bundle. Never let reporting throw.
    if (import.meta.env.VITE_SENTRY_DSN) {
      import('@sentry/react')
        .then((Sentry) => Sentry.captureException(error, { extra: { componentStack: info?.componentStack } }))
        .catch(() => {});
    }
  }

  handleReload = () => {
    this.setState({ hasError: false });
    window.location.assign('/');
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px', fontFamily: 'system-ui, sans-serif', background: '#f8fafc' }}>
          <div style={{ maxWidth: '420px', textAlign: 'center', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '16px', padding: '32px', boxShadow: '0 4px 24px rgba(0,0,0,0.06)' }}>
            <h1 style={{ fontSize: '1.3rem', color: '#0f172a', margin: '0 0 8px' }}>Something went wrong</h1>
            <p style={{ color: '#64748b', fontSize: '0.9rem', margin: '0 0 20px', lineHeight: 1.5 }}>
              An unexpected error occurred. Reloading usually fixes it.
            </p>
            <button
              onClick={this.handleReload}
              style={{ background: '#9c1b2f', color: '#fff', border: 'none', borderRadius: '8px', padding: '10px 20px', fontWeight: 600, cursor: 'pointer' }}
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
