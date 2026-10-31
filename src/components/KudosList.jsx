import { Link } from 'react-router-dom';
import { getInitials } from '../utils/helpers';
import { kudosFor } from '../utils/kudos';
import { formatMessageTime } from '../utils/chat';

/**
 * A list of kudos (newest first). showRecipient: also say who was thanked
 * (department pages, term summary). Props: items, members, max, empty.
 */
export default function KudosList({ items = [], members = [], max = 20, showRecipient = false, viewerId, empty = 'No thanks yet.' }) {
  const byId = (id) => members.find((m) => m && m.id === id);
  const list = items.slice(0, max);
  if (list.length === 0) return <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', padding: '4px 0' }}>{empty}</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      {list.map((k) => {
        const from = byId(k.from);
        const to = byId(k.to);
        return (
          <div key={k.id} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
            <div style={{ width: '30px', height: '30px', borderRadius: '50%', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', fontSize: '0.7rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
              {from?.avatar ? <img src={from.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : getInitials(k.fromName || from?.name || '?')}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                🙏 <Link to={`/app/team/${k.from}`} style={{ fontWeight: 650, color: 'var(--text-primary)', textDecoration: 'none' }}>{from?.name || k.fromName || 'A teammate'}</Link>
                {' thanked '}
                {k.to === viewerId ? 'you' : showRecipient
                  ? <Link to={`/app/team/${k.to}`} style={{ fontWeight: 650, color: 'var(--text-primary)', textDecoration: 'none' }}>{to?.name || 'a teammate'}</Link>
                  : 'them'}
                {kudosFor(k) ? <span style={{ color: 'var(--text-secondary)' }}> {kudosFor(k)}</span> : null}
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
