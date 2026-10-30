import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { LuMonitorSmartphone, LuRefreshCw } from 'react-icons/lu';
import { useData } from '../context/DataContext';
import { tashkentDate } from '../utils/usage';
import { summarizeUsage, dateRange, formatDuration } from '../utils/usageStats';

// Analytics → Website usage (admins only): how much the dashboard is actually
// used — active members, time spent, which pages, when, on what device, and by
// which departments. Data: usage/{uid}_{date}, written by useUsageTracking.

const RANGES = [7, 30, 90];
const ACCENT = 'var(--accent-start)';
const SECOND = 'var(--chart-2)';

const shortDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function Tile({ label, value, sub }) {
  return (
    <div style={{ flex: '1 1 150px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '12px 14px' }}>
      <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>{label}</div>
      <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>{value}</div>
      {sub && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{sub}</div>}
    </div>
  );
}

function Section({ title, sub, children }) {
  return (
    <div style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '16px' }}>
      <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)' }}>{title}</div>
      {sub && <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>{sub}</div>}
      <div style={{ marginTop: '12px' }}>{children}</div>
    </div>
  );
}

/**
 * Single-series column chart: thin columns from one baseline, 4px rounded
 * tops, a hairline baseline, and a tooltip on hover/tap (hit area = the whole
 * column slot, not just the bar). `items`: [{ key, value, label, tip }].
 */
function Columns({ items, height = 140, ariaLabel, every = 1 }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...items.map((i) => i.value));
  const n = items.length || 1;
  const W = 100 / n; // % per slot
  const barW = Math.min(24, Math.max(3, 520 / n));
  const h = items[hover];
  return (
    <div style={{ position: 'relative' }} onMouseLeave={() => setHover(null)}>
      <div role="img" aria-label={ariaLabel} style={{ position: 'relative', height, borderBottom: '1px solid var(--border-subtle)' }}>
        {items.map((it, i) => {
          const pct = (it.value / max) * 100;
          return (
            <div key={it.key}
              onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}
              style={{ position: 'absolute', left: `${i * W}%`, width: `${W}%`, top: 0, bottom: 0, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', cursor: 'default',
                background: hover === i ? 'var(--bg-tertiary)' : 'transparent', borderRadius: '4px 4px 0 0' }}>
              {it.value > 0 && (
                <div style={{ width: barW, maxWidth: 'calc(100% - 2px)', height: `${Math.max(2, pct)}%`, background: ACCENT, borderRadius: '4px 4px 0 0' }} />
              )}
            </div>
          );
        })}
        {h && (
          <div style={{ position: 'absolute', bottom: 'calc(100% + 6px)', left: `${Math.min(80, Math.max(0, hover * W - 10))}%`, background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '6px 10px', fontSize: '0.76rem', color: 'var(--text-primary)', boxShadow: 'var(--shadow-sm)', whiteSpace: 'nowrap', pointerEvents: 'none', zIndex: 2 }}>
            <div style={{ fontWeight: 700 }}>{h.label}</div>
            <div style={{ color: 'var(--text-secondary)' }}>{h.tip}</div>
          </div>
        )}
      </div>
      <div style={{ position: 'relative', height: '18px', marginTop: '4px' }}>
        {items.map((it, i) => ((i % every === 0 && n - 1 - i >= every / 2) || i === n - 1) && (
          <span key={it.key} style={{ position: 'absolute', left: `${(i + 0.5) * W}%`, transform: 'translateX(-50%)', fontSize: '0.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
            {it.axis ?? it.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Horizontal bar with the value at the tip (text in text colours, never the bar colour). */
function Bar({ label, value, max, right, color = ACCENT, to }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '9px' }}>
      <span style={{ width: '130px', fontSize: '0.8rem', color: 'var(--text-secondary)', flexShrink: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {to ? <Link to={to} style={{ color: 'var(--text-primary)', fontWeight: 600, textDecoration: 'none' }}>{label}</Link> : label}
      </span>
      <div style={{ flex: 1, height: '10px', display: 'flex', alignItems: 'center' }}>
        <div style={{ width: `${max > 0 ? Math.max(value > 0 ? 1.5 : 0, (value / max) * 100) : 0}%`, height: '10px', background: color, borderRadius: '0 4px 4px 0' }} />
      </div>
      <span style={{ minWidth: '92px', textAlign: 'right', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-primary)', flexShrink: 0 }}>{right}</span>
    </div>
  );
}

export default function WebsiteUsagePanel() {
  const { fetchUsage, members = [] } = useData();
  const [days, setDays] = useState(30);
  const [docs, setDocs] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [showTable, setShowTable] = useState(false);
  const today = tashkentDate(Date.now());

  // Always fetch the longest range once; switching 7/30/90 is then instant.
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setDocs(await fetchUsage(dateRange(tashkentDate(Date.now()), RANGES[RANGES.length - 1])[0]));
    } catch (err) {
      setError(err?.message || 'Could not load website usage.');
    } finally {
      setLoading(false);
    }
  }, [fetchUsage]);
  useEffect(() => { load(); }, [load]);

  const s = useMemo(() => (docs ? summarizeUsage(docs, members, { today, days }) : null), [docs, members, today, days]);

  const t = s?.totals;
  const deviceTotal = s ? s.devices.mobile + s.devices.desktop : 0;
  const mobilePct = deviceTotal ? Math.round((s.devices.mobile / deviceTotal) * 100) : 0;
  const maxPage = s ? Math.max(1, ...s.pages.map((p) => p.seconds)) : 1;
  const maxDept = s ? Math.max(1, ...s.departments.map((d) => d.seconds)) : 1;
  const maxMember = s ? Math.max(1, ...s.topMembers.map((m) => m.seconds)) : 1;

  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '14px', padding: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <LuMonitorSmartphone style={{ color: ACCENT }} /> Website usage
        </h3>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="view-toggle" style={{ display: 'inline-flex' }}>
            {RANGES.map((r) => (
              <button key={r} className={`view-toggle-btn ${days === r ? 'active' : ''}`} onClick={() => setDays(r)}>{r} days</button>
            ))}
          </div>
          <button type="button" onClick={load} disabled={loading} className="btn-manage-depts" style={{ padding: '6px 12px' }}>
            <LuRefreshCw size={14} /> {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </div>

      {error ? (
        <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', padding: '8px 0' }}>{error}</div>
      ) : !s ? (
        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', padding: '8px 0' }}>Loading website usage…</div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px' }}>
            <Tile label="Active today" value={t.activeToday} sub={`of ${t.members} members`} />
            <Tile label="Active this week" value={t.active7} sub={t.members ? `${Math.round((t.active7 / t.members) * 100)}% of members` : ''} />
            <Tile label={`Active in ${days} days`} value={t.activeRange} sub={t.members ? `${Math.round((t.activeRange / t.members) * 100)}% of members` : ''} />
            <Tile label="Total time" value={formatDuration(t.seconds)} sub={`${t.sessions} visit${t.sessions === 1 ? '' : 's'}`} />
            <Tile label="Time per day of use" value={formatDuration(t.avgSecondsPerActiveDay)} sub="average, per member" />
            <Tile label="Average visit" value={formatDuration(t.avgSessionSeconds)} />
          </div>

          {t.seconds === 0 && t.views === 0 ? (
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', padding: '6px 0 2px' }}>
              No usage recorded in this period yet. It's counted from now on, as members use the dashboard.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '14px' }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <Section title="Active members per day" sub="Members who used the dashboard that day (Tashkent time). Hover a day for details.">
                  <Columns
                    ariaLabel={`Active members per day over the last ${days} days`}
                    every={days <= 7 ? 1 : days <= 30 ? 7 : 21}
                    items={s.daily.map((d) => ({ key: d.date, value: d.members, label: shortDate(d.date), tip: `${d.members} member${d.members === 1 ? '' : 's'} · ${formatDuration(d.seconds)}` }))}
                  />
                  <button type="button" onClick={() => setShowTable((v) => !v)} style={{ marginTop: '6px', background: 'none', border: 'none', padding: 0, fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                    {showTable ? 'Hide numbers' : 'Show as a table'}
                  </button>
                  {showTable && (
                    <div style={{ overflowX: 'auto', marginTop: '8px' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                        <thead><tr style={{ textAlign: 'left', color: 'var(--text-secondary)' }}><th style={{ padding: '4px 6px' }}>Day</th><th style={{ padding: '4px 6px' }}>Active members</th><th style={{ padding: '4px 6px' }}>Time</th></tr></thead>
                        <tbody>
                          {[...s.daily].reverse().map((d) => (
                            <tr key={d.date} style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-primary)' }}>
                              <td style={{ padding: '4px 6px' }}>{shortDate(d.date)}</td><td style={{ padding: '4px 6px' }}>{d.members}</td><td style={{ padding: '4px 6px' }}>{formatDuration(d.seconds)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Section>
              </div>

              <Section title="Time by page" sub="Where members spend their time, and how often each page is opened.">
                {s.pages.map((p) => (
                  <Bar key={p.key} label={p.label} value={p.seconds} max={maxPage} right={`${formatDuration(p.seconds)} · ${p.views} view${p.views === 1 ? '' : 's'}`} />
                ))}
              </Section>

              <Section title="Busiest hours" sub="Time spent by hour of day (Tashkent time).">
                <Columns
                  ariaLabel="Time spent by hour of day"
                  height={120}
                  every={6}
                  items={s.hours.map((h) => ({ key: String(h.hour), value: h.seconds, label: `${String(h.hour).padStart(2, '0')}:00–${String((h.hour + 1) % 24).padStart(2, '0')}:00`, axis: String(h.hour).padStart(2, '0'), tip: formatDuration(h.seconds) }))}
                />
              </Section>

              <Section title="Phone vs computer" sub="Share of time spent on each.">
                {deviceTotal === 0 ? (
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No time recorded yet.</div>
                ) : (
                  <>
                    <div style={{ display: 'flex', gap: '2px', height: '14px' }} role="img" aria-label={`Phone ${mobilePct}%, computer ${100 - mobilePct}%`}>
                      {mobilePct > 0 && <div style={{ width: `${mobilePct}%`, background: ACCENT, borderRadius: mobilePct === 100 ? '4px' : '4px 0 0 4px' }} />}
                      {mobilePct < 100 && <div style={{ width: `${100 - mobilePct}%`, background: SECOND, borderRadius: mobilePct === 0 ? '4px' : '0 4px 4px 0' }} />}
                    </div>
                    <div style={{ display: 'flex', gap: '18px', marginTop: '10px', fontSize: '0.8rem', color: 'var(--text-primary)', flexWrap: 'wrap' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}><span style={{ width: '10px', height: '10px', borderRadius: '3px', background: ACCENT }} /> Phone <strong>{mobilePct}%</strong> <span style={{ color: 'var(--text-muted)' }}>({formatDuration(s.devices.mobile)})</span></span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}><span style={{ width: '10px', height: '10px', borderRadius: '3px', background: SECOND }} /> Computer <strong>{100 - mobilePct}%</strong> <span style={{ color: 'var(--text-muted)' }}>({formatDuration(s.devices.desktop)})</span></span>
                    </div>
                  </>
                )}
              </Section>

              <Section title="By department" sub="Active members out of the department, and their time.">
                {s.departments.map((d) => (
                  <Bar key={d.name} label={d.name} value={d.seconds} max={maxDept} right={`${d.active}/${d.members} · ${formatDuration(d.seconds)}`} />
                ))}
              </Section>

              <Section title="Most active members" sub={`By time spent in the last ${days} days.`}>
                {s.topMembers.map((m) => (
                  <Bar key={m.uid} label={m.name} to={`/app/team/${m.uid}`} value={m.seconds} max={maxMember} right={`${formatDuration(m.seconds)} · ${m.days} day${m.days === 1 ? '' : 's'}`} />
                ))}
              </Section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
