import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useSession } from '../context/DataContext';
import { finishGoogleCalendar } from '../firebase/calendar';

/**
 * /calendar/google — where Google sends a member back after "Connect Google
 * Calendar" (the OAuth redirect URI set in Google Cloud). Hands the code and
 * state to googleCalendarFinish, which checks the state belongs to this
 * signed-in account, then goes back to the profile.
 */
export default function GoogleCalendarReturn() {
  const { currentUser, authLoading } = useSession();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [state, setState] = useState({ kind: 'working' });
  const sent = useRef(false);

  useEffect(() => {
    if (authLoading || sent.current) return;
    sent.current = true;
    const code = params.get('code');
    const st = params.get('state');
    if (params.get('error')) { setState({ kind: 'error', text: 'You didn’t connect Google Calendar. Nothing was changed.' }); return; }
    if (!currentUser) { setState({ kind: 'error', text: 'Sign in first, then connect again from your profile.' }); return; }
    if (!code || !st) { setState({ kind: 'error', text: 'This link isn’t complete. Start again from your profile.' }); return; }
    // Drop the code from the address bar and history straight away.
    window.history.replaceState(null, '', '/calendar/google');
    finishGoogleCalendar(code, st)
      .then((r) => {
        setState({ kind: 'done', canWrite: r?.canWrite });
        setTimeout(() => navigate('/app/profile#calendar-feed', { replace: true }), 1500);
      })
      .catch((e) => setState({ kind: 'error', text: e?.message || 'Couldn’t connect. Try again from your profile.' }));
  }, [authLoading, currentUser, params, navigate]);

  return (
    <main className="privacy-page" aria-live="polite">
      <h1 className="page-title">Google Calendar</h1>
      {state.kind === 'working' && <p>Connecting…</p>}
      {state.kind === 'done' && <p>Connected. {state.canWrite ? 'Your SU meetings and events are being added to a “Student Union” calendar in Google.' : ''} Taking you back to your profile…</p>}
      {state.kind === 'error' && (
        <>
          <p className="ui-field-error" role="alert">{state.text}</p>
          <p><Link className="ui-link" to={currentUser ? '/app/profile#calendar-feed' : '/'}>{currentUser ? 'Back to your profile' : 'Sign in'}</Link></p>
        </>
      )}
    </main>
  );
}
