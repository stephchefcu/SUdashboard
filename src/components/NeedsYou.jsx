import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { needsYou } from '../utils/needsYou';
import { dataHealth } from '../utils/dataHealth';
import { LIVE_STATUS } from '../utils/permissions';
import { LuListChecks, LuNotebookPen, LuKanban, LuCalendarDays, LuClock, LuMegaphone, LuMessageCircle, LuTicket, LuUserPlus, LuCheck, LuBellRing, LuStethoscope } from 'react-icons/lu';
import { Card, SectionTitle } from './ui';

const ICON = { task: LuListChecks, actionItem: LuNotebookPen, chat: LuMessageCircle, event: LuTicket, applications: LuUserPlus, dataHealth: LuStethoscope };
const APPROVAL_ICON = { projects: LuKanban, events: LuCalendarDays, meetings: LuClock, announcements: LuMegaphone };

const MAX = 6;

/**
 * Top of the dashboard: what needs this member now, one tap each. `tasks` and
 * `actions` are the dashboard's own subscriptions (my tasks / my action items).
 */
export default function NeedsYou({ tasks = [], actions = [] }) {
  const {
    currentUser, members = [], departments = [], projects = [], events = [], meetings = [], announcements = [], applications = [], unreadChats = {},
    saveTask, setActionDone, setGoing, saveProject, saveEvent, saveMeeting, saveAnnouncement,
  } = useData();
  const { notify } = useNotify();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(null);
  const [showAll, setShowAll] = useState(false);

  const dataToFix = useMemo(
    () => (currentUser?.isAdmin ? dataHealth({ members, departments, projects, events }).toFix : 0),
    [currentUser?.isAdmin, members, departments, projects, events],
  );
  const items = useMemo(() => needsYou({
    user: currentUser, tasks, actions, projects, events, meetings, announcements, applications, unreadChats, dataToFix,
  }), [currentUser, tasks, actions, projects, events, meetings, announcements, applications, unreadChats, dataToFix]);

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

  const LABEL = { done: 'Done', approve: 'Approve', going: "I'm going", open: 'Open' };
  const shown = showAll ? items : items.slice(0, MAX);

  if (items.length === 0) {
    return (
      <Card variant="quiet" role="region" aria-label="Needs you">
        <SectionTitle style={{ margin: 0 }}>🎉 You’re all caught up</SectionTitle>
        <div className="ui-empty" style={{ color: 'var(--text-secondary)' }}>Nothing due, nothing waiting for you. Nice.</div>
      </Card>
    );
  }

  return (
    <Card variant="primary" role="region" aria-label="Needs you">
      <SectionTitle icon={LuBellRing} count={items.length}>Needs you</SectionTitle>
      {shown.map((it) => {
        const Icon = it.kind === 'approval' ? APPROVAL_ICON[it.col] : ICON[it.kind];
        return (
          <div key={it.key} className="ui-row">
            <span className="ui-row-icon" data-tone={it.tone} aria-hidden="true">{Icon && <Icon />}</span>
            <button type="button" className="ui-row-main" onClick={() => navigate(it.to)}>
              <span className="ui-row-title">{it.title}</span>
              <span className="ui-row-sub" style={it.tone === 'danger' ? { color: 'var(--danger)' } : undefined}>{it.detail}</span>
            </button>
            <button type="button" className={it.action === 'open' ? 'btn-secondary' : 'btn-primary'} disabled={busy === it.key} onClick={() => act(it)}
              style={{ flexShrink: 0, padding: '7px 14px', fontSize: '0.8rem', whiteSpace: 'nowrap', minHeight: '36px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              {it.action === 'done' && busy !== it.key && <LuCheck aria-hidden="true" />}
              {busy === it.key ? '…' : LABEL[it.action]}
            </button>
          </div>
        );
      })}
      {items.length > MAX && (
        <button type="button" className="ui-link" onClick={() => setShowAll((v) => !v)} style={{ marginTop: '8px' }}>
          {showAll ? 'Show less' : `Show ${items.length - MAX} more`}
        </button>
      )}
    </Card>
  );
}
