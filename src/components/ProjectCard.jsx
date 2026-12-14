import { newMessagesText } from '../utils/chat';
import { LuCalendarDays, LuTarget, LuPencil, LuTrash2, LuArchive, LuCircleCheck, LuCircleX, LuLock, LuUserPlus, LuMessageCircle } from 'react-icons/lu';
import { formatDate } from '../utils/helpers';
import { priorityTone, statusLabel } from '../utils/tones';
import { AvatarLinks, Badge } from './ui';
import SmartCheck from './SmartCheck';
import { targetText, resultOf } from '../utils/smart';

const MAX_AVATARS = 3;

export default function ProjectCard({ project, members = [], onEdit, onDelete, onArchive, onStatusChange, onApprove, onDeny, onJoin, onClick, locked = false, unreadChat = false }) {
  const isProposed = (project?.status || '').toLowerCase() === 'proposed';
  const isDenied = (project?.status || '').toLowerCase() === 'denied';
  const assigneesList = project.assignedMembers || project.assignees || [];
  const assignedMembers = members.filter((m) =>
    assigneesList.includes(m.id)
  );
  const visibleMembers = assignedMembers.slice(0, MAX_AVATARS);
  const overflow = assignedMembers.length - MAX_AVATARS;
  const target = targetText(project);
  const result = resultOf(project);




  return (
    <div
      className="project-card"
      onClick={onClick}
      title={locked ? "You can only open projects you're assigned to" : undefined}
      style={{ cursor: onClick ? 'pointer' : 'default', position: 'relative', transition: 'transform 0.2s ease, box-shadow 0.2s ease' }}
    >
      {(onEdit || onDelete || onArchive) && (
        <div className="card-actions" style={{ position: 'absolute', top: '8px', right: '8px', display: 'flex', gap: '4px', zIndex: 10 }}>
          {onEdit && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onEdit(project);
              }}
              className="card-action-btn"
              title="Edit"
            >
              <LuPencil style={{ fontSize: '0.8rem' }} />
            </button>
          )}
          {onArchive && project?.status !== 'archived' && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onArchive(project);
              }}
              className="card-action-btn"
              title="Archive project"
            >
              <LuArchive style={{ fontSize: '0.8rem' }} />
            </button>
          )}
          {onDelete && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete(project);
              }}
              className="card-action-btn hover-danger"
              title="Delete"
            >
              <LuTrash2 style={{ fontSize: '0.8rem' }} />
            </button>
          )}
        </div>
      )}

      {/* Room for however many action icons sit in the corner (always shown on phones). */}
      <div className="project-card-header" style={{ paddingRight: `${[onEdit, onArchive, onDelete].filter(Boolean).length * 32}px` }}>
        <h3>{project?.title || 'Untitled'}</h3>
        <Badge tone={priorityTone(project.priority || 'medium')}>{statusLabel(project.priority || 'medium')}</Badge>
      </div>

      {unreadChat && <span className="chat-new-chip"><LuMessageCircle aria-hidden="true" /> {newMessagesText(unreadChat)}</span>}

      {(isProposed || isDenied) && (
        <div style={{ margin: '4px 0 8px' }}>
          <Badge status={isProposed ? 'proposed' : 'denied'}>{isProposed ? 'Proposed — awaiting approval' : 'Proposal denied'}</Badge>
        </div>
      )}

      <p className="project-card-desc">{project?.description || ''}</p>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', marginTop: '12px' }}>
        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Progress</span>
        <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>{Math.round(project.progress ?? 0)}%</span>
      </div>
      <div className="project-card-progress">
        <div
          className="project-card-progress-bar"
          style={{
            width: `${Math.min(100, Math.max(0, project.progress ?? 0))}%`,
            background: 'var(--accent-start)',
          }}
        />
      </div>

      {/* Quick status switch — three columns on every screen size. */}
      {onStatusChange && (
        <div className="project-status-switch" role="group" aria-label="Status" onClick={(e) => e.stopPropagation()}>
          {[['todo', 'To do'], ['in-progress', 'In progress'], ['done', 'Done']].map(([st, label]) => {
            const isCurrent = (project?.status || 'todo').toLowerCase() === st;
            return (
              <button
                key={st}
                type="button"
                className={`is-${st}${isCurrent ? ' is-current' : ''}`}
                aria-pressed={isCurrent}
                onClick={(e) => { e.stopPropagation(); onStatusChange(project, st); }}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {/* A proposal shows its SMART check, so whoever approves sees what's missing. */}
      {isProposed && <SmartCheck project={project} size="sm" className="project-card-smart" />}

      {/* Target, due date and people laid out like the event and meeting cards (ItemCard). */}
      {(project.dueDate || target) && (
        <ul className="ui-item-card-meta" style={{ marginTop: '12px' }}>
          {target && <li><LuTarget aria-hidden="true" /><span>{result ? `${result.hit ? 'Hit: ' : 'Result: '}${result.text}` : `Target: ${target}`}</span></li>}
          {project.dueDate && <li><LuCalendarDays aria-hidden="true" /><span>Due {formatDate(project.dueDate)}</span></li>}
        </ul>
      )}
      {assignedMembers.length > 0 && (
        <div className="ui-item-card-people" style={{ marginTop: '10px' }}>
          <span className="ui-item-card-people-label">Team ({assignedMembers.length})</span>
          <span className="ui-item-card-avatars">
            <AvatarLinks people={visibleMembers} max={MAX_AVATARS} from={{ label: 'Projects', path: '/app/projects' }} />
            {overflow > 0 && <span className="ui-avatar-more">+{overflow}</span>}
          </span>
        </div>
      )}

      {/* Actions, on the same footer as the event and meeting cards: Approve /
          Deny on a proposal (for its approver), else Join — passed only for a
          running project the user isn't on yet. */}
      {((isProposed && (onApprove || onDeny)) || onJoin || locked) && (
        <div className="ui-item-card-footer" onClick={(e) => e.stopPropagation()}>
          <span className="ui-item-card-action">
            {isProposed && onApprove && (
              <button type="button" className="ui-pill-btn is-primary" onClick={(e) => { e.stopPropagation(); onApprove(project); }}>
                <LuCircleCheck aria-hidden="true" /> Approve
              </button>
            )}
            {isProposed && onDeny && (
              <button type="button" className="ui-pill-btn" onClick={(e) => { e.stopPropagation(); onDeny(project); }}>
                <LuCircleX aria-hidden="true" /> Deny
              </button>
            )}
            {onJoin && (
              <button type="button" className="ui-pill-btn is-primary" onClick={(e) => { e.stopPropagation(); onJoin(project); }}>
                <LuUserPlus aria-hidden="true" /> Join this project
              </button>
            )}
          </span>
          {/* In the footer, not pinned to a corner: there it sat on the priority badge on phones. */}
          {locked && (
            <span className="project-card-locked" title="You can only open projects you're assigned to">
              <LuLock aria-hidden="true" /> View only
            </span>
          )}
        </div>
      )}
    </div>
  );
}
