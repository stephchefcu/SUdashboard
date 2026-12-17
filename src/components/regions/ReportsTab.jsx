import { useMemo, useState } from 'react';
import { LuChevronLeft, LuChevronRight, LuClipboardList, LuInbox, LuSend, LuToggleRight } from 'react-icons/lu';
import { Card, CardHeader, SectionTitle, Badge } from '../ui';
import { useNotify } from '../../context/NotificationContext';
import RegionReportsCard from './RegionReportsCard';
import { ReportBadge, ReportView } from './ReportDialogs';
import { COLOURS, weekLabel } from '../../utils/regions';
import { WEEKDAYS, addDays, mondayOf, tashkentDay, eventsOfWeek, canSteer, toMs } from '../../utils/regionHealth';
import { startReports, regionReportRemind } from '../../firebase/regions';

/**
 * Your department → Reports (phase 3). Leads see every region's week; a
 * regional manager, their own regions; both review what's waiting. A head of
 * region sees their own region's reports, to write them.
 */
export default function ReportsTab({ ctx, reports }) {
  const { dept, regions, words, lead, me, byId, reportRules: rules, colourOf, events = [] } = ctx;
  const { notify } = useNotify();
  const thisWeek = mondayOf(tashkentDay());
  const [week, setWeek] = useState(thisWeek);
  const [open, setOpen] = useState(null); // { region, week }
  const [busy, setBusy] = useState(false);
  const mine = useMemo(() => regions.filter((r) => canSteer(r, me, lead)), [regions, me, lead]);
  const ownIds = [me?.id, me?.uid].filter(Boolean).map(String);
  const headOf = regions.filter((r) => r.headId && ownIds.includes(String(r.headId)));

  if (!rules.on) {
    return (
      <Card>
        <CardHeader icon={LuToggleRight} subtitle={`Each head of ${words.one} answers a few questions every week; their manager reviews it. The bot fills in the member numbers and reminds them before the due day.`}
          action={lead ? <button type="button" className="btn-primary" onClick={() => startReports(dept).then(() => notify('Weekly reports are on. The questions and days are in Settings.', 'success'), (err) => notify(err?.message || 'Could not save.', 'error'))}>Start weekly reports</button> : null}>
          Weekly reports are off
        </CardHeader>
        {!lead && <p className="ui-muted">The department's head or a deputy turns them on.</p>}
      </Card>
    );
  }

  // A head of region who reviews nothing: their own region's reports.
  if (!mine.length) {
    return (
      <div className="region-stack">
        {headOf.length === 0 && <div className="ui-empty">Weekly reports are for heads of {words.many} and their managers.</div>}
        {headOf.map((r) => <RegionReportsCard key={r.id} region={r} ctx={ctx} reports={reports?.[r.id] ?? null} />)}
      </div>
    );
  }

  const waiting = mine.flatMap((r) => (reports?.[r.id] || []).filter((x) => x.status === 'sent').map((x) => ({ region: r, report: x })))
    .sort((a, b) => (toMs(a.report.sentAt) || 0) - (toMs(b.report.sentAt) || 0));
  const remind = async () => {
    setBusy(true);
    try {
      const r = await regionReportRemind(dept.id);
      notify(`Reminded ${r.sent} ${r.sent === 1 ? 'head' : 'heads'} of ${words.one} on Telegram.${r.notLinked ? ` ${r.notLinked} aren't on Telegram with the bot.` : ''}`, 'success');
    } catch (err) {
      notify(err?.message || 'Could not send the reminders.', 'error');
    } finally { setBusy(false); }
  };
  const rep = (r) => (reports?.[r.id] || []).find((x) => x.week === week) || null;
  const today = tashkentDay();

  return (
    <div className="region-grid">
      <Card>
        <SectionTitle icon={LuClipboardList} action={(
          <span className="region-week-nav">
            <button type="button" className="card-action-btn" aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))} disabled={addDays(week, -7) < rules.startWeek}><LuChevronLeft /></button>
            <button type="button" className="card-action-btn" aria-label="Next week" onClick={() => setWeek(addDays(week, 7))} disabled={week >= thisWeek}><LuChevronRight /></button>
          </span>
        )}>{weekLabel(week)}{week === thisWeek ? ' · this week' : ''}</SectionTitle>
        {reports == null ? <div className="ui-empty">Loading…</div> : (
          <div className="region-table-wrap">
            <table className="region-table">
              <thead><tr><th scope="col">{words.One}</th><th scope="col">Head of {words.one}</th><th scope="col">Report</th><th scope="col">Events</th><th scope="col">Colour</th></tr></thead>
              <tbody>
                {mine.map((r) => {
                  const c = colourOf(r);
                  const n = eventsOfWeek(events, r.id, week, today).length;
                  return (
                    <tr key={r.id}>
                      <th scope="row"><button type="button" className="ui-link" onClick={() => setOpen({ region: r, week })}>{r.name}</button></th>
                      <td>{byId.get(r.headId)?.name || <span className="ui-muted">—</span>}</td>
                      <td><ReportBadge report={rep(r)} week={week} rules={rules} hasHead={!!r.headId} /></td>
                      <td>{n || <span className="ui-muted">—</span>}</td>
                      <td>{c ? <Badge tone={COLOURS[c.key].tone}>{COLOURS[c.key].label}</Badge> : <span className="ui-muted">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="ui-muted" style={{ marginBottom: 0 }}>Due {WEEKDAYS[rules.dueDay - 1]}. Events: tagged with the {words.one}, held that week.</p>
      </Card>

      <div className="region-stack">
        <Card variant="primary">
          <SectionTitle icon={LuInbox} count={waiting.length}>Waiting for your review</SectionTitle>
          {waiting.length === 0 ? <div className="ui-empty">Nothing waiting.</div> : waiting.map(({ region: r, report: x }) => (
            <div key={`${r.id}-${x.week}`} className="ui-row">
              <button type="button" className="ui-row-main" onClick={() => setOpen({ region: r, week: x.week })}>
                <span className="ui-row-title">{r.name}</span>
                <span className="ui-row-sub">{weekLabel(x.week)}{byId.get(x.by) ? ` · from ${byId.get(x.by).name}` : ''}</span>
              </button>
              <button type="button" className="ui-pill-btn is-primary" onClick={() => setOpen({ region: r, week: x.week })}>Review</button>
            </div>
          ))}
        </Card>
        {lead && (
          <Card variant="quiet">
            <CardHeader icon={LuSend} subtitle={`The bot reminds heads of ${words.many} on ${WEEKDAYS[rules.remindDay - 1]} at ${rules.remindHour}:00. Managers get a summary on Monday morning.`}
              action={<button type="button" className="btn-secondary" onClick={remind} disabled={busy}>Remind everyone missing</button>}>
              Reminders
            </CardHeader>
          </Card>
        )}
        {headOf.map((r) => <RegionReportsCard key={r.id} region={r} ctx={ctx} reports={reports?.[r.id] ?? null} />)}
      </div>

      {open && (
        <ReportView isOpen onClose={() => setOpen(null)} region={open.region} week={open.week} ctx={ctx} canReview
          report={(reports?.[open.region.id] || []).find((x) => x.week === open.week) || null} />
      )}
    </div>
  );
}
