import { newMessagesText } from '../utils/chat';
import { LuCalendarDays, LuMapPin, LuMessageCircle, LuCircleCheck, LuArchive, LuKanban, LuUsers, LuRotateCcw } from 'react-icons/lu';
import { categoryColors } from '../utils/helpers';
import { Badge } from './ui';
import ItemCard from './ItemCard';

const when = (e) => [
  e.date && new Date(e.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }),
  [e.time, e.endTime].filter(Boolean).join(' – '),
].filter(Boolean).join(' · ');

/**
 * An event on the shared calendar card (ItemCard) — the same layout as a
 * meeting. The main action is "I'm going" (or "Mark finished" for an undated
 * event's organiser); handlers the viewer may not use are simply not passed.
 */
export default function EventCard({ event, members = [], onEdit, onDelete, onApprove, onDeny, onFinished, onRestore, isGoing = false, onToggleGoing, unreadChat = false, style, onClick }) {
  const status = (event.status || 'upcoming').toLowerCase();
  const isProposed = status === 'proposed';
  const byId = (id) => members.find((m) => m && m.id === id);
  const organisers = (Array.isArray(event.assignedMembers) ? event.assignedMembers : []).map(byId).filter(Boolean);
  const proposer = byId(event.proposedBy || event.organizer);
  const place = [[event.city, event.branch].filter(Boolean).join(' · '), event.location].filter(Boolean).join(' — ');
  const goingCount = Array.isArray(event.going) ? event.going.length : 0;
  const category = event.category || 'General';

  const action = (
    <>
      {onToggleGoing && (
        <button type="button" aria-pressed={isGoing} className={`ui-pill-btn ${isGoing ? 'is-success' : 'is-primary'}`} onClick={(e) => { e.stopPropagation(); onToggleGoing(event, !isGoing); }}>
          <LuCircleCheck aria-hidden="true" /> {isGoing ? "You're going" : "I'm going"}
        </button>
      )}
      {!isProposed && status !== 'archived' && onFinished && (
        <button type="button" className="ui-pill-btn" onClick={(e) => { e.stopPropagation(); onFinished(event); }}>
          <LuArchive aria-hidden="true" /> Mark finished
        </button>
      )}
      {status === 'archived' && onRestore && (
        <button type="button" className="ui-pill-btn" onClick={(e) => { e.stopPropagation(); onRestore(event); }}>
          <LuRotateCcw aria-hidden="true" /> Restore
        </button>
      )}
    </>
  );

  return (
    <ItemCard
      status={status}
      tags={[
        <Badge key="cat"><span className="ui-cat-dot" style={{ background: categoryColors[category] || categoryColors.General }} />{category}</Badge>,
      ]}
      title={event.title || 'Untitled event'}
      notes={[
        isProposed && proposer && `Proposed by ${proposer.name}`,
        unreadChat && <span key="chat" className="chat-new-chip"><LuMessageCircle aria-hidden="true" /> {newMessagesText(unreadChat)}</span>,
      ]}
      description={event.description}
      meta={[
        { icon: LuCalendarDays, text: when(event) },
        { icon: LuMapPin, text: place },
        { icon: LuKanban, text: event.linkedProjectTitle && `Project: ${event.linkedProjectTitle}` },
        { icon: LuUsers, text: goingCount > 0 && `${goingCount} going` },
      ]}
      people={organisers}
      from={{ label: 'Projects & events', path: '/app/events' }}
      peopleLabel="Organisers"
      action={(onToggleGoing || onFinished || onRestore) ? action : null}
      onEdit={onEdit && (() => onEdit(event))}
      onDelete={onDelete && (() => onDelete(event))}
      onApprove={onApprove && (() => onApprove(event))}
      onDeny={onDeny && (() => onDeny(event))}
      onClick={onClick}
      style={style}
    />
  );
}
