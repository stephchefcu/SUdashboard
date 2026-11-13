import { LuPencil, LuTrash2, LuCircleCheck, LuCircleX } from 'react-icons/lu';
import { Avatar, Badge } from './ui';
import { toneOf } from '../utils/tones';

const MAX_AVATARS = 5;
const stop = (fn) => (e) => { e.stopPropagation(); fn(); };

/**
 * The one card for things on the calendar — events (Events page, a project's
 * Events tab) and meetings — so they read the same everywhere:
 *
 *   tags (category / department / repeats) ........... status badge
 *   Title
 *   note lines (proposed by, from project, new messages)
 *   meta lines with an icon (when, where, organiser, going)
 *   people: label, avatar stack, count
 *   footer: Approve / Deny on a proposal (for its approver), else the main
 *           action, on the left; edit and delete on the right
 *
 * The left stripe takes the status's tone. Clicking the card opens details.
 *
 * @param {{
 *   status: string, tags?: any[], title: string, notes?: any[],
 *   meta?: {icon: any, text: any}[], people?: Object[], peopleLabel?: string,
 *   action?: any, onEdit?: () => void, onDelete?: () => void,
 *   onApprove?: () => void, onDeny?: () => void, onClick?: () => void,
 *   description?: string, style?: Object,
 * }} props
 */
export default function ItemCard({ status = 'upcoming', tags = [], title, notes = [], meta = [], people = [], peopleLabel, action, onEdit, onDelete, onApprove, onDeny, onClick, description, style }) {
  const isProposal = String(status).toLowerCase() === 'proposed';
  const showApproval = isProposal && (onApprove || onDeny);
  const hasFooter = showApproval || action || onEdit || onDelete;
  return (
    <article
      className="ui-item-card"
      data-tone={toneOf(status)}
      onClick={onClick}
      style={{ cursor: onClick ? 'pointer' : 'default', ...style }}
      title={onClick ? 'Open details' : undefined}
    >
      <div className="ui-item-card-top">
        <span className="ui-item-card-tags">{tags.filter(Boolean)}</span>
        <Badge status={status} />
      </div>

      <h3 className="ui-item-title ui-item-card-title">{title}</h3>
      {notes.filter(Boolean).map((n, i) => <div key={i} className="ui-item-card-note">{n}</div>)}
      {description && <p className="ui-item-card-desc">{description}</p>}

      {meta.length > 0 && (
        <ul className="ui-item-card-meta">
          {meta.filter((m) => m && m.text).map(({ icon: Icon, text }, i) => (
            <li key={i}><Icon aria-hidden="true" /><span>{text}</span></li>
          ))}
        </ul>
      )}

      {people.length > 0 && (
        <div className="ui-item-card-people">
          <span className="ui-item-card-people-label">{peopleLabel} ({people.length})</span>
          <span className="ui-item-card-avatars">
            {people.slice(0, MAX_AVATARS).map((m) => <span key={m.id || m.name} title={m.name} className="ui-avatar-stack"><Avatar member={m} size={26} /></span>)}
            {people.length > MAX_AVATARS && <span className="ui-avatar-more">+{people.length - MAX_AVATARS}</span>}
          </span>
        </div>
      )}

      {hasFooter && (
        <div className="ui-item-card-footer" onClick={(e) => e.stopPropagation()}>
          <span className="ui-item-card-action">
            {showApproval ? (
              <>
                {onApprove && <button type="button" className="ui-pill-btn is-success" onClick={stop(onApprove)}><LuCircleCheck aria-hidden="true" /> Approve</button>}
                {onDeny && <button type="button" className="ui-pill-btn is-danger" onClick={stop(onDeny)}><LuCircleX aria-hidden="true" /> Deny</button>}
              </>
            ) : action}
          </span>
          {onEdit && <button type="button" className="card-action-btn" title="Edit" aria-label="Edit" onClick={stop(onEdit)}><LuPencil /></button>}
          {onDelete && <button type="button" className="card-action-btn hover-danger" title="Delete" aria-label="Delete" onClick={stop(onDelete)}><LuTrash2 /></button>}
        </div>
      )}
    </article>
  );
}
