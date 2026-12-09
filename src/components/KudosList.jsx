import { Link } from 'react-router-dom';
import { Avatar } from './ui';
import { kudosFor, kudosRoute } from '../utils/kudos';
import { formatMessageTime } from '../utils/chat';

/**
 * A list of kudos (newest first). showRecipient: also say who was thanked
 * (department pages, term summary). Props: items, members, max, empty.
 */
export default function KudosList({ items = [], members = [], max = 20, showRecipient = false, viewerId, empty = 'No thanks yet.' }) {
  const byId = (id) => members.find((m) => m && m.id === id);
  const list = items.slice(0, max);
  if (list.length === 0) return <div className="ui-empty">{empty}</div>;
  const name = { fontWeight: 650, color: 'var(--text-primary)', textDecoration: 'none' };
  return (
    <div>
      {list.map((k) => {
        const from = byId(k.from);
        const to = byId(k.to);
        return (
          <div key={k.id} className="ui-row" style={{ alignItems: 'flex-start' }}>
            <Avatar member={{ name: from?.name || k.fromName, avatar: from?.avatar }} size={34} />
            <div className="ui-row-main">
              <div style={{ fontSize: '0.88rem', color: 'var(--text-primary)', lineHeight: 1.4 }}>
                <Link to={`/app/team/${encodeURIComponent(k.from)}`} style={name}>{from?.name || k.fromName || 'A teammate'}</Link>
                {' thanked '}
                {k.to === viewerId ? 'you' : showRecipient
                  ? <Link to={`/app/team/${encodeURIComponent(k.to)}`} style={name}>{to?.name || 'a teammate'}</Link>
                  : 'them'}
                {kudosFor(k) ? (() => {
                  const to = kudosRoute(k, { viewerIsRecipient: !!viewerId && k.to === viewerId });
                  return (
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {' for '}
                      {to ? <Link to={to} className="ui-inline-link">{k.itemTitle}</Link> : k.itemTitle}
                    </span>
                  );
                })() : null}
              </div>
              {k.message && <div style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', fontStyle: 'italic', marginTop: '2px', overflowWrap: 'anywhere' }}>“{k.message}”</div>}
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>{formatMessageTime(k.createdAt)}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
