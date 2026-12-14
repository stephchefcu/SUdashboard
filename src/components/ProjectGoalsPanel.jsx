import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { LuTarget } from 'react-icons/lu';
import { useWork, useHistory } from '../context/DataContext';
import { useRememberedView } from '../hooks/useRememberedView';
import { useAims } from '../hooks/useAims';
import { goalStats } from '../utils/smart';
import { Badge, StatTile, LoadingPast } from './ui';

const DAY = 864e5;
const PERIODS = [90, 180, 365];
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Analytics → Project goals (SMART): how many finished projects hit their
 * target, results still missing, which term aims have work behind them (an aim
 * with none shows "No projects yet"), and the latest results.
 */
export default function ProjectGoalsPanel() {
  const { projects = [] } = useWork();
  const aims = useAims();
  const historyReady = useHistory();
  const [days, setDays] = useRememberedView('analytics:goalsDays', 180, PERIODS);
  // Date.now() only when the inputs change, not on every render.
  const r = useMemo(() => goalStats(projects, aims, Date.now() - days * DAY), [projects, aims, days]);

  const title = <h3 className="ui-section-title" style={{ margin: 0 }}><LuTarget aria-hidden="true" /> Project goals</h3>;
  if (!historyReady) {
    return <div className="ui-card">{title}<LoadingPast>Loading projects…</LoadingPast></div>;
  }

  const missing = r.targeted - r.withResult;
  const hitRate = r.withResult ? Math.round((r.hit / r.withResult) * 100) : null;
  return (
    <div className="ui-card" id="project-goals">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
        {title}
        <div className="view-toggle" role="group" aria-label="Goals period">
          {PERIODS.map((d) => (
            <button key={d} type="button" className={`view-toggle-btn ${days === d ? 'active' : ''}`} aria-pressed={days === d} onClick={() => setDays(d)}>{d} days</button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: '12px', marginBottom: '18px' }}>
        <StatTile label="Targets hit" value={r.withResult ? `${r.hit} of ${r.withResult}` : '—'}
          hint={hitRate == null ? 'No results yet' : `${hitRate}% of recorded results`}
          tone={hitRate == null ? undefined : hitRate >= 75 ? 'success' : hitRate >= 50 ? 'warning' : 'danger'} />
        <StatTile label="Results missing" value={missing} hint={missing ? 'Finished, with a target, no result' : 'All recorded'} />
        <StatTile label="SMART ✓" value={r.total ? `${r.smart} of ${r.total}` : '—'} hint="Projects with all five letters" />
      </div>

      {aims.length > 0 && (
        <>
          <div className="ui-card-subtitle" style={{ marginBottom: '6px' }}>By term aim</div>
          {r.byAim.map(({ aim, open, finished, hit }) => (
            <div key={aim.id} className="ui-row">
              <div className="ui-row-main">
                <span className="ui-row-title">{aim.name}</span>
                <span className="ui-row-sub">
                  {open + finished === 0 ? 'No projects yet' : [open && `${open} open`, finished && `${finished} finished`, hit && `${hit} hit the target`].filter(Boolean).join(' · ')}
                </span>
              </div>
              {open + finished === 0 && <Badge tone="warning">Nobody on it</Badge>}
            </div>
          ))}
          {r.noAim > 0 && <p className="ui-row-sub" style={{ margin: '8px 0 0' }}>{plural(r.noAim, 'project')} with no term aim.</p>}
        </>
      )}

      <div className="ui-card-subtitle" style={{ margin: '18px 0 6px' }}>Latest results</div>
      {r.results.length === 0 ? (
        <p className="ui-row-sub" style={{ margin: 0 }}>No results yet. When a project with a target is finished, its people are asked how it went.</p>
      ) : r.results.slice(0, 8).map(({ project, result }) => (
        <div key={project.id} className="ui-row">
          <Link to={`/app/projects/${project.id}`} className="ui-row-main" style={{ textDecoration: 'none' }}>
            <span className="ui-row-title">{project.title}</span>
            <span className="ui-row-sub">{result.text}</span>
          </Link>
          <Badge tone={result.hit ? 'success' : 'warning'}>{result.hit ? 'Hit' : 'Missed'}</Badge>
        </div>
      ))}
    </div>
  );
}
