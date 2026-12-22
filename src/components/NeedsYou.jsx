import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSession, usePeople, useWork, useChatState, useActions } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { needsYou } from '../utils/needsYou';
import { regionNeeds } from '../utils/regionNeeds';
import { deptOf, hasRegions } from '../utils/regions';
import { useRegions } from '../firebase/regions';
import { dataHealth } from '../utils/dataHealth';
import { LIVE_STATUS } from '../utils/permissions';
import { LuListChecks, LuNotebookPen, LuKanban, LuCalendarDays, LuClock, LuMessageCircle, LuTicket, LuUserPlus, LuCheck, LuBellRing, LuStethoscope, LuInbox, LuLightbulb, LuSend, LuTarget, LuClipboardList } from 'react-icons/lu';
import { Card, SectionTitle } from './ui';
import { RequestAnswerModal } from './Requests';
import { recordResult } from '../utils/recordResult';

const ICON = { task: LuListChecks, actionItem: LuNotebookPen, chat: LuMessageCircle, event: LuTicket, applications: LuUserPlus, dataHealth: LuStethoscope, request: LuInbox, idea: LuLightbulb, telegram: LuSend, result: LuTarget, region: LuClipboardList };
const APPROVAL_ICON = { projects: LuKanban, events: LuCalendarDays, meetings: LuClock };

const MAX = 6;

/**
 * Top of the dashboard: what needs this member now, one tap each. `tasks` and
 * `actions` are the dashboard's own subscriptions (my tasks / my action items).
 */
export default function NeedsYou({ tasks = [], actions = [] }) {
  const { currentUser } = useSession();
  const { members = [], departments = [], applications = [], suggestions = [] } = usePeople();
  const { projects = [], events = [], meetings = [], requests = [] } = useWork();
  const { unreadChats = {}, ideasSeen = {} } = useChatState();
  const { saveTask, setActionDone, setGoing, saveProject, saveEvent, saveMeeting } = useActions();
  const { notify, undoable, promptText } = useNotify();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(null);
  const [showAll, setShowAll] = useState(false);
  // Approvals wait out their Undo window before they're written; meanwhile the
  // row is hidden here.
  const [deferred, setDeferred] = useState(() => new Set());
  // The request being answered: from its row, or a link (/app?request=<id>, e.g. from Telegram).
  const [answering, setAnswering] = useState(null);
  const [params, setParams] = useSearchParams();
  const linked = params.get('request');
  useEffect(() => {
    if (!linked) return;
    const r = requests.find((x) => x.id === linked);
    if (!r) return; // not loaded yet (or not yours) — wait
    setAnswering(r.id);
    setParams((p) => { const n = new URLSearchParams(p); n.delete('request'); return n; }, { replace: true });
  }, [linked, requests, setParams]);
  const answeringReq = answering ? requests.find((x) => x.id === answering) : null;
  const nameOf = useMemo(() => {
    const names = new Map();
    members.forEach((m) => { if (m?.name) { names.set(String(m.id), m.name); if (m.uid) names.set(String(m.uid), m.name); } });
    return (id) => names.get(String(id)) || '';
  }, [members]);

  const dataToFix = useMemo(
    () => (currentUser?.isAdmin ? dataHealth({ members, departments, projects, events, meetings }).toFix : 0),
    [currentUser?.isAdmin, members, departments, projects, events, meetings],
  );
  // Your department's regions (only its own members load them): my weekly report, reports I review.
  const myDept = useMemo(() => { const d = deptOf(currentUser, departments); return d && hasRegions(d) ? d : null; }, [currentUser, departments]);
  const { regions } = useRegions(myDept?.id || null);
  const regionRows = useMemo(() => (myDept && regions?.length ? regionNeeds({
    user: currentUser, dept: myDept, regions, memberOf: (id) => members.find((m) => m && (String(m.id) === String(id) || String(m.uid) === String(id))) || null,
  }) : []), [myDept, regions, currentUser, members]);
  const items = useMemo(() => needsYou({
    user: currentUser, tasks, actions, projects, events, meetings, applications, unreadChats, dataToFix, requests, suggestions, ideasSeen, nameOf, regionRows,
  }).filter((it) => !deferred.has(it.key)), [currentUser, tasks, actions, projects, events, meetings, applications, unreadChats, dataToFix, requests, suggestions, ideasSeen, nameOf, regionRows, deferred]);

  const SAVE = { projects: saveProject, events: saveEvent, meetings: saveMeeting };
  const act = async (it) => {
    if (it.action === 'open') { navigate(it.to); return; }
    if (it.action === 'answer') { setAnswering(it.item.id); return; }
    if (it.action === 'result') { await recordResult(it.item, { promptText, saveProject, notify }); return; }
    setBusy(it.key);
    try {
      if (it.kind === 'task') {
        const { projectId, ...task } = it.item;
        const done = { ...task, status: 'done' };
        await saveTask(projectId, done, { base: task });
        undoable.done('Task done ✅', () => saveTask(projectId, task, { base: done }));
      } else if (it.kind === 'actionItem') {
        await setActionDone(it.item, true);
        undoable.done('Action item done ✅', () => setActionDone(it.item, false));
      } else if (it.action === 'going') {
        await setGoing(it.item, true);
        undoable.done(`You're going to “${it.item.title || 'the event'}” 🎉`, () => setGoing(it.item, false));
      } else if (it.action === 'approve') {
        // An approval can announce to everyone, which can't be taken back, so it
        // is written only once the Undo window has passed.
        setDeferred((s) => new Set(s).add(it.key));
        const unhide = () => setDeferred((s) => { const n = new Set(s); n.delete(it.key); return n; });
        undoable.later(`Approved “${it.item.title || 'the proposal'}”`,
          async () => { try { await SAVE[it.col]({ ...it.item, status: LIVE_STATUS[it.col] }, { base: it.item }); } finally { unhide(); } },
          { onUndo: unhide });
      }
    } catch (err) {
      notify(err?.message || 'That didn’t work — please try again.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const LABEL = { done: 'Done', approve: 'Approve', going: "I'm going", open: 'Open', answer: 'Answer', result: 'Add result' };
  const answerModal = answeringReq && <RequestAnswerModal request={answeringReq} onClose={() => setAnswering(null)} />;
  const shown = showAll ? items : items.slice(0, MAX);

  if (items.length === 0) {
    return (
      <Card variant="quiet" role="region" aria-label="Needs you">
        <SectionTitle style={{ margin: 0 }}>🎉 You’re all caught up</SectionTitle>
        <div className="ui-empty" style={{ color: 'var(--text-secondary)' }}>Nothing due, nothing waiting for you. Nice.</div>
        {answerModal}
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
            <button type="button" className="ui-row-main" onClick={() => (it.action === 'answer' ? act(it) : navigate(it.to))}>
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
      {answerModal}
    </Card>
  );
}
