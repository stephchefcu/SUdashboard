import { useState } from 'react';
import { LuPencil, LuTrash2, LuMegaphone, LuSend, LuPlus } from 'react-icons/lu';
import { useWork, useActions } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { CardHeader, Badge } from './ui';
import { noticeState, startLabel, untilLabel } from '../utils/notices';
import NoticeForm from './NoticeForm';

const STATE = {
  live: { label: 'Showing', tone: 'success' },
  scheduled: { label: 'Scheduled', tone: 'info' },
  ended: { label: 'Ended', tone: 'neutral' },
};

/** Settings card: every dashboard notice (showing, scheduled, ended) to post, edit or remove. */
export default function NoticesSettings() {
  const { notices = [] } = useWork();
  const { deleteNotice } = useActions();
  const { confirm } = useNotify();
  const [editing, setEditing] = useState(undefined);
  const now = Date.now();
  const order = { live: 0, scheduled: 1, ended: 2 };
  const list = [...notices].sort((a, b) => order[noticeState(a, now)] - order[noticeState(b, now)]);

  const remove = async (n) => {
    if (await confirm({ title: 'Remove this notice?', message: `“${n.title}” is deleted for everyone.`, confirmText: 'Remove', tone: 'danger' })) deleteNotice(n);
  };

  return (
    <div className="ui-card ui-card-lg" style={{ display: 'flex', flexDirection: 'column' }}>
      <CardHeader icon={LuMegaphone} subtitle="Messages at the top of everyone’s dashboard">Dashboard notices</CardHeader>
      <button type="button" className="btn-primary" style={{ alignSelf: 'flex-start', marginBottom: '16px' }} onClick={() => setEditing(null)}>
        <LuPlus aria-hidden="true" /> Post a notice
      </button>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '360px', overflowY: 'auto' }}>
        {list.length === 0 && <div className="ui-empty">No notices yet.</div>}
        {list.map((n) => {
          const st = STATE[noticeState(n, now)];
          return (
            <div key={n.id} className="ui-list-item" style={{ alignItems: 'flex-start' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="ui-item-title" style={{ overflowWrap: 'anywhere' }}>{n.title}</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginTop: '2px' }}>
                  <Badge tone={st.tone}>{st.label}</Badge>
                  {n.tone === 'important' && <Badge tone="danger">Important</Badge>}
                  <span>{startLabel(n)} · {untilLabel(n).replace(/^Until/, 'until')}</span>
                  {n.telegram && <span title={n.telegramSentAt ? 'Sent on Telegram' : 'Goes to Telegram when it starts'}><LuSend aria-hidden="true" /> {n.telegramSentAt ? 'Sent' : 'Telegram'}</span>}
                </div>
              </div>
              <button type="button" className="card-action-btn" aria-label={`Edit notice “${n.title}”`} title="Edit" onClick={() => setEditing(n)}><LuPencil /></button>
              <button type="button" className="card-action-btn hover-danger" aria-label={`Remove notice “${n.title}”`} title="Remove" onClick={() => remove(n)}><LuTrash2 /></button>
            </div>
          );
        })}
      </div>
      {editing !== undefined && <NoticeForm notice={editing} onClose={() => setEditing(undefined)} />}
    </div>
  );
}
