import { useMemo, useState } from 'react';
import { LuTarget, LuTrophy } from 'react-icons/lu';
import { Card, SectionTitle, Badge, Segmented } from '../ui';
import { useNotify } from '../../context/NotificationContext';
import { GOAL_LABEL, SCORE_PARTS, addMonths, bestHeads, goalProgress, monthOf, tashkentDay } from '../../utils/regionHealth';
import { setRegionGoal } from '../../firebase/regions';

const monthName = (month) => new Date(`${month}-15T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const PLACES = ['🥇', '🥈', '🥉'];

/**
 * Your department → Growth (phase 4): each region's members goal for the month
 * (the leads set it; the bot's counts measure it) and the month's best head of
 * region — a score from the goal, weekly reports on time and events held.
 */
export default function GrowthTab({ ctx }) {
  const { regions, words, lead, byId, reportRules: rules, events = [] } = ctx;
  const today = tashkentDay();
  const thisMonth = monthOf(today);
  const [month, setMonth] = useState(thisMonth);
  const months = [addMonths(thisMonth, -1), thisMonth, ...(lead ? [addMonths(thisMonth, 1)] : [])];
  const future = month > thisMonth;
  const editable = lead && month >= thisMonth;

  const rows = useMemo(() => regions.map((r) => ({ region: r, p: goalProgress(r, month, today) })), [regions, month, today]);
  const ranked = useMemo(() => (future ? [] : bestHeads(regions, { month, events, reports: rules })
    .filter((x) => x.score > 0)), [regions, month, events, rules, future]);
  const withGoal = rows.filter((x) => x.p.goal);
  const reached = withGoal.filter((x) => x.p.status === 'reached').length;

  return (
    <div className="region-stack">
      <Segmented label="Month" value={month} onChange={setMonth}
        options={months.map((m) => ({ value: m, label: m === thisMonth ? 'This month' : m < thisMonth ? 'Last month' : 'Next month' }))} />

      <div className="region-grid">
        <Card>
          <SectionTitle icon={LuTarget} action={withGoal.length ? <Badge tone={reached === withGoal.length ? 'success' : 'neutral'}>{reached} of {withGoal.length} reached</Badge> : null}>
            Members goals · {monthName(month)}
          </SectionTitle>
          <div className="region-table-wrap">
            <table className="region-table">
              <thead><tr><th scope="col">{words.One}</th><th scope="col">Start</th><th scope="col">{month < thisMonth ? 'End' : 'Now'}</th><th scope="col">Goal</th><th scope="col">Progress</th></tr></thead>
              <tbody>
                {rows.map(({ region: r, p }) => (
                  <tr key={r.id}>
                    <th scope="row">{r.name}</th>
                    <td>{p.start ?? <span className="ui-muted">—</span>}</td>
                    <td>{p.end ?? <span className="ui-muted">—</span>}{p.joined != null && p.joined !== 0 && <span className="ui-muted"> ({p.joined > 0 ? '+' : ''}{p.joined})</span>}</td>
                    <td>{editable ? <GoalInput region={r} month={month} /> : (p.goal ?? <span className="ui-muted">—</span>)}</td>
                    <td>
                      {p.goal && p.progress != null && <span className="region-progress" aria-hidden="true"><span style={{ width: `${Math.round(Math.min(1, p.progress) * 100)}%` }} /></span>}
                      {!future && <Badge tone={GOAL_LABEL[p.status].tone}>{GOAL_LABEL[p.status].label}</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="ui-muted" style={{ marginBottom: 0 }}>
            A goal is the members a {words.one}'s community group should have by the month's end; the bot's nightly count measures it.
            {lead ? ' Set this month\'s and next month\'s here.' : ''}
          </p>
        </Card>

        <Card variant="primary">
          <SectionTitle icon={LuTrophy}>Best head of {words.one}{month === thisMonth ? ' · so far' : ''}</SectionTitle>
          {future ? <div className="ui-empty">Comes once the month starts.</div> : ranked.length === 0 ? <div className="ui-empty">Nothing to score yet.</div> : ranked.slice(0, 8).map((x, i) => (
            <div key={x.regionId} className="ui-row">
              <span className="region-place" aria-hidden="true">{PLACES[i] || `${i + 1}.`}</span>
              <div className="ui-row-main">
                <span className="ui-row-title">{byId.get(x.headId)?.name || 'Head of region'} · {x.name}</span>
                <span className="ui-row-sub">
                  {[
                    x.goal ? `goal ${Math.round((x.parts.goal ?? 0) * 100)}%` : x.joined != null ? `${x.joined >= 0 ? '+' : ''}${x.joined} members` : null,
                    x.reports ? `${x.reports.onTime} of ${x.reports.due} reports on time` : null,
                    `${x.events} ${x.events === 1 ? 'event' : 'events'}`,
                  ].filter(Boolean).join(' · ')}
                </span>
              </div>
              <Badge tone={i === 0 ? 'success' : 'neutral'}>{x.score}</Badge>
            </div>
          ))}
          <p className="ui-muted" style={{ marginBottom: 0 }}>
            Out of 100: the members goal ({SCORE_PARTS.goal}), weekly reports on time ({SCORE_PARTS.reports}) and events held ({SCORE_PARTS.events}; 2 is full).
            Without a goal, growth counts (10% is full). On the 1st the bot tells the head, the deputies and the winner.
          </p>
        </Card>
      </div>
    </div>
  );
}

/** A lead's goal field: saved when it loses focus. */
function GoalInput({ region, month }) {
  const { notify } = useNotify();
  const saved = region.goals?.[month] ?? '';
  const [value, setValue] = useState(String(saved));
  const [seen, setSeen] = useState(saved);
  if (seen !== saved) { setSeen(saved); setValue(String(saved)); }
  const save = async () => {
    const v = value.trim();
    const n = v === '' ? null : Number(v);
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 100000)) { notify('Use a whole number of members.', 'error'); setValue(String(saved)); return; }
    if ((n ?? '') === saved) return;
    try { await setRegionGoal(region, month, n); notify(n == null ? 'Goal removed.' : `${region.name}: ${n} members by the month's end.`, 'success'); } catch (err) { notify(err?.message || 'Could not save.', 'error'); }
  };
  return (
    <input className="form-input region-goal-input" type="number" inputMode="numeric" min={1} aria-label={`Goal for ${region.name}`}
      value={value} onChange={(e) => setValue(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
  );
}
