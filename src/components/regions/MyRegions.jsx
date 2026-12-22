import { useNavigate } from 'react-router-dom';
import { LuMapPin, LuClipboardList, LuTarget, LuActivity, LuMap } from 'react-icons/lu';
import { Card, SectionTitle, Badge } from '../ui';
import { COLOURS, attention, isRegionHead, regionMembers, weekLabel, whyText } from '../../utils/regions';
import { GOAL_LABEL, REPORT_LABEL, goalProgress, mondayOf, monthOf, reportStatus, reportTodos, tashkentDay, weeksToReview } from '../../utils/regionHealth';
import { dueLabel } from '../../utils/needsYou';
import { RegionFixRow } from './RegionFixes';

const DO = { changes: 'Fix and send again', missing: 'Send it now', draft: 'Finish and send', open: 'Write report' };

/** A head of region's own region, first on the page: the report, the goal, why it has its colour. */
export function OwnRegions({ ctx }) {
  return ctx.regions.filter((r) => isRegionHead(r, ctx.me)).map((r) => <OwnRegion key={r.id} region={r} ctx={ctx} />);
}

function OwnRegion({ region, ctx }) {
  const { base, colourOf, healthOf, seen, reportRules: rules, reports, words } = ctx;
  const navigate = useNavigate();
  const today = tashkentDay();
  const path = `${base}/${encodeURIComponent(region.id)}`;
  const c = colourOf(region);
  const own = reports?.[region.id];
  const todos = own ? reportTodos(region, { rules, reports: own }) : [];
  const thisWeek = mondayOf(today);
  const current = (own || []).find((x) => x.week === thisWeek) || null;
  const status = REPORT_LABEL[reportStatus(current, { week: thisWeek, rules }).key];
  const goal = goalProgress(region, monthOf(today), today);
  const members = regionMembers(region).count;
  const weak = seen ? (healthOf(region)?.signals || []).filter((s) => s.rating === 'bad' || s.rating === 'weak') : null;

  return (
    <Card variant="primary" role="region" aria-label={`Your ${words.one}`}>
      <SectionTitle icon={LuMapPin} action={c ? <Badge tone={COLOURS[c.key].tone}>{COLOURS[c.key].label}</Badge> : null}>Your {words.one} · {region.name}</SectionTitle>
      {rules.on && !own && <div className="ui-empty">Loading your reports…</div>}
      {todos.map((t, i) => (
        <div key={t.week} className="ui-row">
          <span className="ui-row-icon" data-tone={t.key === 'missing' ? 'danger' : t.key === 'changes' ? 'warning' : 'info'} aria-hidden="true"><LuClipboardList /></span>
          <div className="ui-row-main">
            <span className="ui-row-title">Weekly report</span>
            <span className="region-signal-value">{weekLabel(t.week)} · {t.key === 'changes' ? 'Your reviewer asked for changes' : t.key === 'missing' ? 'overdue, you can still send it' : dueLabel(t.due, today)}</span>
          </div>
          <button type="button" className={`ui-pill-btn${i === 0 ? ' is-primary' : ''}`} onClick={() => navigate(`${path}?report=${t.week}`)}>{DO[t.key]}</button>
        </div>
      ))}
      {rules.on && own && todos.length === 0 && (
        <div className="ui-row">
          <span className="ui-row-icon" data-tone="success" aria-hidden="true"><LuClipboardList /></span>
          <div className="ui-row-main"><span className="ui-row-title">This week's report</span><span className="region-signal-value">Nothing to do.</span></div>
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
      )}
      <div className="ui-row">
        <span className="ui-row-icon" aria-hidden="true"><LuTarget /></span>
        <div className="ui-row-main">
          <span className="ui-row-title">{goal.goal ? `${goal.end ?? members} of ${goal.goal} members` : `${members} members`}</span>
          <span className="region-signal-value">{goal.goal ? "This month's goal" : 'No goal set for this month'}</span>
        </div>
        {goal.goal && goal.progress != null && <span className="region-progress" aria-hidden="true"><span style={{ width: `${Math.round(Math.min(1, goal.progress) * 100)}%` }} /></span>}
        {goal.goal && <Badge tone={GOAL_LABEL[goal.status].tone}>{GOAL_LABEL[goal.status].label}</Badge>}
      </div>
      {weak && weak.length > 0 && (
        <div className="ui-row">
          <span className="ui-row-icon" data-tone="warning" aria-hidden="true"><LuActivity /></span>
          <div className="ui-row-main"><span className="ui-row-title">What to improve</span><span className="region-signal-value">{weak.map((s) => `${s.label.split(',')[0]}: ${s.value}`).join(' · ')}</span></div>
        </div>
      )}
      <button type="button" className="ui-link" style={{ marginTop: 10 }} onClick={() => navigate(path)}>Open {region.name}</button>
    </Card>
  );
}

const BY_COLOUR = { R: 0, Y: 1, N: 2, G: 3 };

/** A regional manager's own regions, worst first: reports to review, then what's wrong, then the rest. */
export function ManagedRegions({ regions, ctx, owes, onFix }) {
  const { colourOf, reports, words, byId } = ctx;
  const problems = new Map(attention(regions, colourOf, owes).map((x) => [x.region.id, x]));
  const rows = regions.map((r) => ({ region: r, item: problems.get(r.id), review: weeksToReview(r, reports?.[r.id])[0] }))
    .sort((a, b) => (!!b.review - !!a.review) || (!!b.item?.red - !!a.item?.red)
      || ((b.item?.why.length || 0) - (a.item?.why.length || 0))
      || ((BY_COLOUR[colourOf(a.region)?.key] ?? 2) - (BY_COLOUR[colourOf(b.region)?.key] ?? 2))
      || String(a.region.name).localeCompare(String(b.region.name)));
  return (
    <Card variant="primary" role="region" aria-label={`Your ${words.many}`}>
      <SectionTitle icon={LuMap} count={rows.length}>Your {words.many}</SectionTitle>
      {rows.map(({ region: r, item, review }) => (
        <RegionFixRow key={r.id} region={r} ctx={ctx} onFix={onFix} review={review} fixes={item?.fixes} sub={byId.get(r.headId)?.name}
          why={[review ? 'Report waiting for your review' : null, ...whyText(item)].filter(Boolean).join(' · ') || 'Nothing needs you here'} />
      ))}
    </Card>
  );
}
