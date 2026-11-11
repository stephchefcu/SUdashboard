import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { needsYou } from '../utils/needsYou';
import { LIVE_STATUS } from '../utils/permissions';

const MAX = 6;

/**
 * Top of the dashboard: what needs this member now, one tap each. `tasks` and
 * `actions` are the dashboard's own subscriptions (my tasks / my action items).
 */
export default function NeedsYou({ tasks = [], actions = [] }) {
  const {
    currentUser, projects = [], events = [], meetings = [], announcements = [], applications = [], unreadChats = {},
    saveTask, setActionDone, setGoing, saveProject, saveEvent, saveMeeting, saveAnnouncement,
  } = useData();
  const { notify } = useNotify();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(null);
  const [showAll, setShowAll] = useState(false);

  const items = useMemo(() => needsYou({
    user: currentUser, tasks, actions, projects, events, meetings, announcements, applications, unreadChats,
  }), [currentUser, tasks, actions, projects, events, meetings, announcements, applications, unreadChats]);

  const SAVE = { projects: saveProject, events: saveEvent, meetings: saveMeeting, announcements: saveAnnouncement };
  const act = async (it) => {
    if (it.action === 'open') { navigate(it.to); return; }
    setBusy(it.key);
    try {
      if (it.kind === 'task') {
        const { projectId, ...task } = it.item;
        await saveTask(projectId, { ...task, status: 'done' }, { base: task });
        notify('Task done ✅', 'success');
      } else if (it.kind === 'actionItem') {
        await setActionDone(it.item, true);
        notify('Action item done ✅', 'success');
      } else if (it.action === 'going') {
        await setGoing(it.item, true);
        notify(`You're going to “${it.item.title || 'the event'}” 🎉`, 'success');
      } else if (it.action === 'approve') {
        await SAVE[it.col]({ ...it.item, status: LIVE_STATUS[it.col] }, { base: it.item });
        notify(`Approved “${it.item.title || 'the proposal'}”`, 'success');
      }
    } catch (err) {
      notify(err?.message || 'That didn’t work — please try again.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const LABEL = { done: '✔️ Done', approve: 'Approve', going: "I'm going", open: 'Open' };
  const shown = showAll ? items : items.slice(0, MAX);

  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '14px', padding: '18px', marginBottom: 'var(--space-lg)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: items.length ? '10px' : 0 }}>
        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
          {items.length ? 'Needs you' : '🎉 You’re all caught up'}
        </h3>
        {items.length > 0 && (
          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', background: 'var(--bg-tertiary)', borderRadius: '999px', padding: '2px 8px' }}>{items.length}</span>
        )}
      </div>
      {items.length === 0 ? (
        <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '4px' }}>Nothing due, nothing waiting for you. Nice.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {shown.map((it) => (
            <div key={it.key} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 0', borderTop: '1px solid var(--border-subtle)' }}>
              <span aria-hidden="true" style={{ fontSize: '1.1rem', width: '24px', textAlign: 'center', flexShrink: 0 }}>{it.icon}</span>
              <button type="button" onClick={() => navigate(it.to)}
                style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                <span style={{ display: 'block', fontSize: '0.9rem', fontWeight: 650, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.title}</span>
                <span style={{ display: 'block', fontSize: '0.76rem', color: it.detail.startsWith('Overdue') ? 'var(--danger, #dc2626)' : 'var(--text-muted)', marginTop: '1px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.detail}</span>
              </button>
              <button type="button" className={it.action === 'open' ? 'btn-secondary' : 'btn-primary'} disabled={busy === it.key} onClick={() => act(it)}
                style={{ flexShrink: 0, padding: '7px 14px', fontSize: '0.8rem', whiteSpace: 'nowrap', minHeight: '36px' }}>
                {busy === it.key ? '…' : LABEL[it.action]}
              </button>
            </div>
          ))}
          {items.length > MAX && (
            <button type="button" onClick={() => setShowAll((v) => !v)}
              style={{ marginTop: '8px', alignSelf: 'flex-start', background: 'none', border: 'none', color: 'var(--accent-start)', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', padding: 0 }}>
              {showAll ? 'Show less' : `Show ${items.length - MAX} more`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
