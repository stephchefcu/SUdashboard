import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuStethoscope, LuPencil, LuWrench, LuSend, LuArrowRight, LuWandSparkles } from 'react-icons/lu';
import { useSession, usePeople, useWork, useActions } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { dataHealth, accountId } from '../utils/dataHealth';
import { Collapsible, Avatar, Badge } from './ui';

const SHOW = 5;

/**
 * Admin-only card on the Team page: what to tidy in the team's records, with a
 * one-tap fix where there is a safe one (see src/utils/dataHealth.js).
 * `onEdit(member)` opens the Team page's member editor.
 */
export default function DataHealth({ onEdit, forceOpen = false }) {
  const { currentUser } = useSession();
  const { members = [], departments = [] } = usePeople();
  const { projects = [], events = [], meetings = [] } = useWork();
  const { saveProject, saveEvent, saveMeeting, adminTelegramLink } = useActions();
  const { notify } = useNotify();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(null);
  const [expanded, setExpanded] = useState({});
  const health = useMemo(() => dataHealth({ members, departments, projects, events, meetings }), [members, departments, projects, events, meetings]);
  const fixable = health.groups.flatMap((g) => g.items.filter((it) => it.fix));

  useEffect(() => {
    if (forceOpen) document.getElementById('data-health')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [forceOpen]);

  if (currentUser?.isAdmin !== true || health.groups.length === 0) return null;

  const run = async (key, fn) => {
    setBusy(key);
    try { await fn(); } catch (err) { notify(err?.message || 'That didn’t work — please try again.', 'error'); } finally { setBusy(null); }
  };
  const SAVE = { projects: saveProject, events: saveEvent, meetings: saveMeeting };
  // A field-level patch (only the people fields change), so nothing else on the
  // item is overwritten by this copy.
  const apply = ({ col, item, patch }) => SAVE[col]({ ...item, ...patch }, { base: item });
  const fix = (it) => run(it.key, async () => {
    await apply(it.fix);
    notify(`Fixed “${it.title}”`, 'success');
  });
  const fixAll = () => run('all', async () => {
    let done = 0;
    for (const it of fixable) {
      try { await apply(it.fix); done += 1; } catch { /* counted below */ }
    }
    const failed = fixable.length - done;
    notify(failed ? `Fixed ${done}; ${failed} didn’t work — try those one by one.` : `Fixed ${done} ${done === 1 ? 'item' : 'items'}`, failed ? 'error' : 'success');
  });
  const copyLink = (it) => run(it.key, async () => {
    const { url } = await adminTelegramLink(accountId(it.member));
    try {
      await navigator.clipboard.writeText(url);
      notify(`Link copied — send it to ${it.title}. It works once, for 7 days.`, 'success');
    } catch {
      window.prompt(`Copy this link and send it to ${it.title}:`, url);
    }
  });

  const button = (it) => {
    const dis = busy === it.key || busy === 'all';
    if (it.fix) return <button type="button" className="btn-primary ui-btn-sm" disabled={dis} onClick={() => fix(it)}><LuWrench aria-hidden="true" /> {dis ? 'Fixing…' : 'Fix'}</button>;
    if (it.telegram) return <button type="button" className="btn-secondary ui-btn-sm" disabled={dis} onClick={() => copyLink(it)} title="Copy a 7-day link that connects their Telegram"><LuSend aria-hidden="true" /> {dis ? '…' : 'Copy link'}</button>;
    if (it.member && onEdit) return <button type="button" className="btn-secondary ui-btn-sm" onClick={() => onEdit(it.member)}><LuPencil aria-hidden="true" /> Edit</button>;
    if (it.to) return <button type="button" className="btn-secondary ui-btn-sm" onClick={() => navigate(it.to)}>Open <LuArrowRight aria-hidden="true" /></button>;
    return null;
  };

  return (
    <Collapsible
      id="data-health" icon={LuStethoscope} defaultOpen={false} forceOpen={forceOpen}
      title={health.toFix ? `Data health · ${health.toFix} to fix` : 'Data health · all tidy'}
    >
      {fixable.length > 1 && (
        <div className="ui-health-fixall">
          <span className="ui-card-subtitle">{fixable.length} of these have a safe fix.</span>
          <button type="button" className="btn-primary ui-btn-sm" disabled={!!busy} onClick={fixAll}>
            <LuWandSparkles aria-hidden="true" /> {busy === 'all' ? 'Fixing…' : `Fix all ${fixable.length}`}
          </button>
        </div>
      )}
      {health.groups.map((g) => {
        const all = !!expanded[g.id];
        const items = all ? g.items : g.items.slice(0, SHOW);
        return (
          <section key={g.id} className="ui-health-group" aria-label={g.title}>
            <div className="ui-health-head">
              <span className="ui-row-title">{g.title}</span>
              <Badge tone={g.tone}>{g.items.length}</Badge>
            </div>
            <div className="ui-card-subtitle" style={{ marginBottom: '6px' }}>{g.hint}</div>
            {items.map((it) => (
              <div key={it.key} className="ui-row">
                {it.member && <Avatar member={it.member} size={30} />}
                <div className="ui-row-main">
                  <span className="ui-row-title">{it.title}</span>
                  {it.detail && <span className="ui-row-sub" style={{ whiteSpace: 'normal' }}>{it.detail}</span>}
                </div>
                {button(it)}
              </div>
            ))}
            {g.items.length > SHOW && (
              <button type="button" className="ui-link" onClick={() => setExpanded((e) => ({ ...e, [g.id]: !all }))}>
                {all ? 'Show less' : `Show ${g.items.length - SHOW} more`}
              </button>
            )}
          </section>
        );
      })}
    </Collapsible>
  );
}
