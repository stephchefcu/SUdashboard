import { useEffect, useMemo, useState } from 'react';
import { LuTriangleAlert, LuInfo, LuPencil, LuTrash2, LuPlus } from 'react-icons/lu';
import { useSession, useWork, useActions } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { liveNotices, nextNoticeChange, untilLabel } from '../utils/notices';
import NoticeForm from './NoticeForm';

/** Re-render when a notice starts or ends (at most a day ahead; the timer's limit). */
function useNoticeClock(notices) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const next = nextNoticeChange(notices, now);
    if (next == null) return undefined;
    const t = setTimeout(() => setNow(Date.now()), Math.min(Math.max(next - Date.now() + 500, 1000), 864e5));
    return () => clearTimeout(t);
  }, [notices, now]);
  return now;
}

/**
 * The top of the dashboard: admin notices showing now, for everyone, until they
 * end or an admin removes them (members can't close them). Admins also get Edit /
 * Remove on each and "Post a notice".
 */
export default function NoticeBoard() {
  const { currentUser } = useSession();
  const { notices = [] } = useWork();
  const { deleteNotice } = useActions();
  const { confirm } = useNotify();
  const now = useNoticeClock(notices);
  const live = useMemo(() => liveNotices(notices, now), [notices, now]);
  const [editing, setEditing] = useState(undefined); // undefined = closed, null = new
  const isAdmin = !!currentUser?.isAdmin;

  const remove = async (n) => {
    if (await confirm({ title: 'Remove this notice?', message: `“${n.title}” disappears from everyone’s dashboard.`, confirmText: 'Remove', tone: 'danger' })) deleteNotice(n);
  };

  if (!live.length && !isAdmin) return null;
  return (
    <div className="notice-board">
      {live.map((n) => {
        const Icon = n.tone === 'important' ? LuTriangleAlert : LuInfo;
        return (
          <section key={n.id} className={`notice-banner is-${n.tone === 'important' ? 'important' : 'info'}`} aria-label={`Notice: ${n.title}`}>
            <Icon className="notice-icon" aria-hidden="true" />
            <div className="notice-main">
              <div className="notice-title">{n.title}</div>
              {n.body && <div className="notice-body">{n.body}</div>}
              {isAdmin && <div className="notice-meta">{untilLabel(n)}</div>}
            </div>
            {isAdmin && (
              <div className="notice-actions">
                <button type="button" className="card-action-btn" aria-label={`Edit notice “${n.title}”`} title="Edit" onClick={() => setEditing(n)}><LuPencil /></button>
                <button type="button" className="card-action-btn hover-danger" aria-label={`Remove notice “${n.title}”`} title="Remove" onClick={() => remove(n)}><LuTrash2 /></button>
              </div>
            )}
          </section>
        );
      })}
      {isAdmin && (
        <button type="button" className="ui-link notice-add" onClick={() => setEditing(null)}>
          <LuPlus aria-hidden="true" /> Post a notice to everyone
        </button>
      )}
      {editing !== undefined && <NoticeForm notice={editing} onClose={() => setEditing(undefined)} />}
    </div>
  );
}
