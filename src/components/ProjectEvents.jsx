import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuPlus } from 'react-icons/lu';
import { useData } from '../context/DataContext';
import { canAccess, needsApproval } from '../utils/permissions';
import EventCard from './EventCard';
import { PastLink, BackToList } from './ui';

const HIDDEN_UNLESS_PARTY = ['proposed', 'denied'];
const NOT_ON = ['proposed', 'denied', 'cancelled', 'archived', 'completed'];

/**
 * A project's events (events whose linkedProjectId is this project), on the
 * same cards as the Events page, with an "Add event" that opens the Events form
 * already linked to it. Same visibility as the Events page: proposals and
 * denied events only for their people. Past ones sit behind "See past events".
 */
export default function ProjectEvents({ project }) {
  const navigate = useNavigate();
  const { events = [], members = [], currentUser, settings = {}, setGoing } = useData();
  const [showPast, setShowPast] = useState(false);
  const todayStr = new Date().toLocaleDateString('en-CA');
  const myUid = currentUser?.uid || currentUser?.id;

  const { upcoming, past } = useMemo(() => {
    const linked = (Array.isArray(events) ? events : []).filter((e) => e && e.linkedProjectId === project.id
      && (!HIDDEN_UNLESS_PARTY.includes((e.status || '').toLowerCase()) || canAccess(e, currentUser)));
    const isPast = (e) => (e.status || '').toLowerCase() === 'archived' || (!!e.date && e.date < todayStr);
    const byDate = (a, b) => String(a.date || '').localeCompare(String(b.date || ''));
    return {
      upcoming: linked.filter((e) => !isPast(e)).sort(byDate),
      past: linked.filter(isPast).sort(byDate).reverse(),
    };
  }, [events, project.id, currentUser, todayStr]);

  const addLabel = currentUser?.isAdmin || !needsApproval(settings, 'events') ? 'Add event' : 'Propose event';
  const shown = showPast ? past : upcoming;
  const canRsvp = (e) => !!myUid && !NOT_ON.includes((e.status || 'upcoming').toLowerCase()) && (!e.date || e.date >= todayStr);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '16px' }}>
        {showPast
          ? <BackToList onClick={() => setShowPast(false)}>Back to upcoming</BackToList>
          : <h2 className="ui-section-title is-lg" style={{ margin: 0 }}>Events</h2>}
        <button className="btn-primary" onClick={() => navigate(`/app/events?new=1&project=${encodeURIComponent(project.id)}`)}>
          <LuPlus /> {addLabel}
        </button>
      </div>

      {shown.length === 0 ? (
        <div className="empty-state">
          <h3>{showPast ? 'No past events' : 'No events coming up'}</h3>
          <p>{showPast ? 'Finished events of this project show up here.' : 'Add one to get people together for this project.'}</p>
        </div>
      ) : (
        <div className="ui-card-grid">
          {shown.map((e) => (
            <EventCard
              key={e.id}
              event={e}
              members={members}
              onClick={() => navigate(`/app/events?open=${encodeURIComponent(e.id)}`)}
              isGoing={Array.isArray(e.going) && e.going.includes(myUid)}
              onToggleGoing={canRsvp(e) ? (ev, going) => setGoing(ev, going) : undefined}
            />
          ))}
        </div>
      )}

      {!showPast && past.length > 0 && <PastLink onClick={() => setShowPast(true)} count={past.length}>See past events</PastLink>}
    </div>
  );
}
