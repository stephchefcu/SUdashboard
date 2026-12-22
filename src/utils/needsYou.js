// "Needs you" — the short list at the top of the dashboard: what this member
// should act on now, each with a one-tap action. Pure; the dashboard supplies
// the data and performs the actions. Dates are Tashkent days.

import { newMessagesText } from './chat';
import { canApproveProposal, isMine } from './permissions';
import { needsResult, targetText } from './smart';
import { hasNewAnswer, ideaStatusLabel } from './ideas';

const DAY = 864e5;
const tkDay = (ms) => new Date(ms + 5 * 3600e3).toISOString().slice(0, 10);
const lc = (s) => String(s || '').toLowerCase();
const LIVE_EVENT = (e) => !['proposed', 'denied', 'cancelled', 'archived', 'completed'].includes(lc(e.status || 'upcoming'));

/** "Overdue" / "Due today" / "Due tomorrow" / "Due Fri 13 Nov" for a YYYY-MM-DD within reach. */
export function dueLabel(date, today) {
  if (!date) return '';
  if (date < today) return 'Overdue';
  if (date === today) return 'Due today';
  const t = Date.parse(`${today}T00:00:00Z`);
  if (date === new Date(t + DAY).toISOString().slice(0, 10)) return 'Due tomorrow';
  return `Due ${new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}`;
}

const dayLabel = (date, today) => {
  if (date === today) return 'Today';
  const t = Date.parse(`${today}T00:00:00Z`);
  if (date === new Date(t + DAY).toISOString().slice(0, 10)) return 'Tomorrow';
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
};

/**
 * Items, most urgent first: { key, kind, tone, title, detail, rank, action, item, to }
 * (tone: 'danger' overdue · 'warning' due today / waiting on you · 'info' · 'accent' · 'neutral')
 * kind/action: task → 'done' · actionItem → 'done' · approval → 'approve' ·
 * chat → 'open' · event → 'going' · applications → 'open' · request → 'answer' · result → 'result'.
 * - tasks / action items: open, mine, due within `dueDays` days or overdue
 *   (tasks in finished projects and action items sent to a project are skipped);
 * - approvals: proposals routed to me (admins: all);
 * - requests: pending requests sent to me (a meeting / a project), `nameOf(id)` names the sender;
 * - chats: unread project / event chats;
 * - events: live events in the next 7 days I haven't said I'm going to (max 3);
 * - applications (admins): one row with the count;
 * - my suggestions with an answer I haven't read yet;
 * - results: my projects finished in the last 30 days with a target and no result yet (SMART);
 * - Telegram lost (the bot was blocked / the chat deleted): reconnect;
 * - region work (`regionRows`, ready-made by utils/regionNeeds.js): my weekly report, reports to review;
 * - data health (admins): one row with the count of records to fix (last).
 */
export function needsYou({
  user, tasks = [], actions = [], projects = [], events = [], meetings = [],
  applications = [], unreadChats = {}, dataToFix = 0, requests = [], suggestions = [], ideasSeen = {}, regionRows = [], nameOf = () => '', now = Date.now(), dueDays = 3,
} = {}) {
  if (!user?.id) return [];
  const today = tkDay(now);
  const horizon = tkDay(now + dueDays * DAY);
  const week = tkDay(now + 7 * DAY);
  const out = [...regionRows];
  const closed = new Set(projects.filter((p) => ['done', 'archived'].includes(lc(p.status))).map((p) => String(p.id)));
  const byId = (list, id) => list.find((x) => x && String(x.id) === String(id));
  const rankDue = (d) => (d < today ? 0 : d === today ? 1 : 3);
  const toneDue = (d) => (d < today ? 'danger' : d === today ? 'warning' : 'neutral');

  tasks.forEach((t) => {
    if (!t || lc(t.status) === 'done' || !t.dueDate || t.dueDate > horizon || closed.has(String(t.projectId))) return;
    // Every open project is loaded (utils/liveWindow.js), so a project that
    // isn't is long finished: its leftover tasks are not work any more.
    const project = byId(projects, t.projectId);
    if (!project) return;
    out.push({
      key: `task-${t.projectId}-${t.id}`, kind: 'task', tone: toneDue(t.dueDate), rank: rankDue(t.dueDate), sort: t.dueDate,
      title: t.title || 'Task', detail: [dueLabel(t.dueDate, today), project?.title].filter(Boolean).join(' · '),
      action: 'done', item: t, to: `/app/projects/${t.projectId}`,
    });
  });
  actions.forEach((a) => {
    if (!a || a.done || a.taskId || !a.dueDate || a.dueDate > horizon) return;
    out.push({
      key: `action-${a.id}`, kind: 'actionItem', tone: toneDue(a.dueDate), rank: rankDue(a.dueDate), sort: a.dueDate,
      title: a.text || 'Action item', detail: [dueLabel(a.dueDate, today), a.meetingTitle && `from “${a.meetingTitle}”`].filter(Boolean).join(' · '),
      action: 'done', item: a, to: a.meetingId ? `/app/meetings?open=${a.meetingId}` : '/app/meetings',
    });
  });

  const approvals = [
    ['projects', projects, (p) => `/app/projects/${p.id}`],
    ['events', events, (e) => `/app/events?open=${e.id}`],
    ['meetings', meetings, (m) => `/app/meetings?open=${m.id}`],
  ];
  approvals.forEach(([col, list, to]) => list.forEach((x) => {
    if (!x || lc(x.status) !== 'proposed') return;
    const may = canApproveProposal(x, user);
    if (!may || x.proposedBy === user.id) return;
    out.push({
      key: `approve-${col}-${x.id}`, kind: 'approval', tone: 'warning', rank: 2, sort: String(x.createdAt || ''),
      title: x.title || 'Proposal', detail: `Waiting for your approval · ${col.slice(0, -1)}`,
      action: 'approve', col, item: x, to: to(x),
    });
  }));

  requests.forEach((r) => {
    if (!r || r.status !== 'pending' || String(r.to) !== String(user.id)) return;
    const from = nameOf(r.from);
    out.push({
      key: `request-${r.id}`, kind: 'request', tone: 'warning', rank: 2, sort: String(r.createdAt || ''),
      title: r.title || 'Request', detail: `${r.kind === 'project' ? 'Project' : 'Meeting'} request${from ? ` from ${from}` : ''}`,
      action: 'answer', item: r, to: `/app?request=${r.id}`,
    });
  });

  Object.keys(unreadChats || {}).forEach((key) => {
    const [kind, ...rest] = key.split('_');
    const id = rest.join('_');
    const item = byId(kind === 'projects' ? projects : events, id);
    if (!item) return;
    out.push({
      key: `chat-${key}`, kind: 'chat', tone: 'info', rank: 2, sort: '',
      title: item.title || 'Chat', detail: newMessagesText(unreadChats[key]),
      action: 'open', item, to: kind === 'projects' ? `/app/projects/${id}?tab=chat` : `/app/events?chat=${id}`,
    });
  });

  events.filter((e) => e && LIVE_EVENT(e) && e.date && e.date >= today && e.date <= week
    && !(Array.isArray(e.going) && e.going.includes(user.id)) && e.organizer !== user.id)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .slice(0, 3)
    .forEach((e) => out.push({
      key: `event-${e.id}`, kind: 'event', tone: 'neutral', rank: 4, sort: e.date,
      title: e.title || 'Event', detail: [dayLabel(e.date, today), e.time, e.location].filter(Boolean).join(' · '),
      action: 'going', item: e, to: `/app/events?open=${e.id}`,
    }));

  projects.forEach((p) => {
    if (!p || !isMine(p, user) || !needsResult(p, now)) return;
    out.push({
      key: `result-${p.id}`, kind: 'result', tone: 'info', rank: 3, sort: String(p.completedAt || p.dueDate || ''),
      title: `How did “${p.title || 'the project'}” go?`, detail: `Add the result · target ${targetText(p)}`,
      action: 'result', item: p, to: `/app/projects/${p.id}`,
    });
  });

  suggestions.forEach((s) => {
    if (!s || String(s.author) !== String(user.id) || !hasNewAnswer(s, ideasSeen)) return;
    out.push({
      key: `idea-${s.id}`, kind: 'idea', tone: ideaStatusLabel(s) === 'Done' ? 'success' : 'info', rank: 3, sort: String(s.answeredAt || ''),
      title: `Your idea: ${s.title || 'Suggestion'}`, detail: `An admin answered · ${ideaStatusLabel(s)}`,
      action: 'open', item: s, to: `/app/suggestions?open=${s.id}`,
    });
  });

  // Telegram stopped taking the bot's messages (blocked / chat deleted — the
  // server disconnected it and stamped telegramLostAt): ask them to reconnect.
  if (user.telegramLostAt && !user.telegramChatId) {
    out.push({
      key: 'telegram-lost', kind: 'telegram', tone: 'warning', rank: 2, sort: '',
      title: 'Telegram isn’t getting your messages', detail: 'The bot was blocked or the chat deleted · connect it again from your profile',
      action: 'open', to: '/app/profile',
    });
  }

  const pending = user.isAdmin ? applications.filter((a) => a && lc(a.status || 'pending') === 'pending').length : 0;
  if (pending) {
    out.push({
      key: 'applications', kind: 'applications', tone: 'accent', rank: 2, sort: '',
      title: `${pending} new application${pending === 1 ? '' : 's'}`, detail: 'People waiting to join the SU',
      action: 'open', to: '/app/applications',
    });
  }

  if (user.isAdmin && dataToFix > 0) {
    out.push({
      key: 'data-health', kind: 'dataHealth', tone: 'neutral', rank: 5, sort: '',
      title: `${dataToFix} thing${dataToFix === 1 ? '' : 's'} to tidy in the team’s records`, detail: 'Data health on the Team page',
      action: 'open', to: '/app/team?health=1',
    });
  }

  return out.sort((a, b) => a.rank - b.rank || String(a.sort).localeCompare(String(b.sort)));
}
