import { useEffect, useState } from 'react';
import { LuClipboardList, LuPencil } from 'react-icons/lu';
import { Card, SectionTitle } from '../ui';
import { ReportBadge, ReportForm, ReportView } from './ReportDialogs';
import { weekLabel, isRegionHead as isWriterOf } from '../../utils/regions';
import { addDays, mondayOf, reportStatus, tashkentDay, canSteer, WEEKDAYS } from '../../utils/regionHealth';

const SHOWN = 6;

/**
 * A region's weekly reports (phase 3): the last weeks with their status. Its
 * head of region writes this week's (or a missed one) from here; its reviewers
 * open one to approve it or ask for changes. `openWeek` (a ?report= link) opens
 * that week at once.
 */
export default function RegionReportsCard({ region, ctx, reports, openWeek, onOpened }) {
  const { reportRules: rules, me, lead } = ctx;
  const [open, setOpen] = useState(null); // { week, mode: 'form' | 'view' }
  const writer = isWriterOf(region, me);
  const reviewer = canSteer(region, me, lead);
  const thisWeek = mondayOf(tashkentDay());
  const weeks = Array.from({ length: SHOWN }, (_, i) => addDays(thisWeek, -7 * i)).filter((w) => w >= rules.startWeek);
  const byWeek = new Map((reports || []).map((r) => [r.week, r]));
  const current = byWeek.get(thisWeek);
  const editable = (rep) => !rep || ['draft', 'sent', 'changes'].includes(rep.status);

  useEffect(() => {
    if (!openWeek || reports == null) return;
    const rep = byWeek.get(openWeek);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a ?report= link opens its week once, after the reports load
    setOpen({ week: openWeek, mode: writer && (!rep || ['draft', 'changes'].includes(rep.status)) ? 'form' : 'view' });
    onOpened?.();
  }, [openWeek, reports]); // eslint-disable-line react-hooks/exhaustive-deps

  const action = !writer ? null : !current ? "Write this week's report"
    : current.status === 'draft' ? 'Finish and send'
      : current.status === 'changes' ? 'Fix and send again'
        : current.status === 'sent' ? 'Edit' : null;
  const dueText = `Due ${WEEKDAYS[rules.dueDay - 1]}`;

  return (
    <Card>
      <SectionTitle icon={LuClipboardList} action={action ? (
        <button type="button" className="ui-pill-btn is-primary" onClick={() => setOpen({ week: thisWeek, mode: 'form' })}><LuPencil aria-hidden="true" /> {action}</button>
      ) : null}>Weekly reports</SectionTitle>
      {reports == null ? <div className="ui-empty">Loading…</div> : weeks.map((w) => {
        const rep = byWeek.get(w);
        const st = reportStatus(rep, { week: w, rules, hasHead: !!region.headId });
        return (
          <div key={w} className="ui-row">
            <button type="button" className="ui-row-main" onClick={() => setOpen({ week: w, mode: writer && editable(rep) && (!rep || rep.status !== 'sent') ? 'form' : 'view' })}>
              <span className="ui-row-title">{weekLabel(w)}{w === thisWeek ? ' · this week' : ''}</span>
              <span className="ui-row-sub">{w === thisWeek && st.key === 'open' ? dueText : rep?.status === 'changes' && rep.reviewNote ? `“${rep.reviewNote}”` : st.key === 'missing' && writer ? 'Not sent — you can still send it, late' : ''}</span>
            </button>
            <ReportBadge report={rep} week={w} rules={rules} hasHead={!!region.headId} />
          </div>
        );
      })}
      {!region.headId && <p className="ui-muted">No head of region yet, so nobody writes reports here.</p>}
      {reviewer && !writer && <p className="ui-muted" style={{ marginBottom: 0 }}>Open a report to approve it or ask for changes.</p>}

      {open?.mode === 'form' && writer && (
        <ReportForm isOpen onClose={() => setOpen(null)} region={region} week={open.week} report={byWeek.get(open.week) || null} ctx={ctx} />
      )}
      {open?.mode === 'view' && (
        <ReportView isOpen onClose={() => setOpen(null)} region={region} week={open.week} report={byWeek.get(open.week) || null} ctx={ctx}
          canReview={reviewer} onEdit={writer && editable(byWeek.get(open.week)) ? () => setOpen({ week: open.week, mode: 'form' }) : null} />
      )}
    </Card>
  );
}
