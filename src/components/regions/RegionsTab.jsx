import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuMap, LuUsers, LuTriangleAlert, LuBot, LuDownload, LuMove } from 'react-icons/lu';
import { Card, SectionTitle, StatTile, Badge, Segmented, Avatar } from '../ui';
import RegionMap from './RegionMap';
import RegionMapEditor from './RegionMapEditor';
import { COLOURS, attention, regionMembers } from '../../utils/regions';
import { formatDate } from '../../utils/helpers';

/**
 * Your department → Regions: totals, the map, what needs attention (leads and
 * managers) and each manager's regions.
 */
export default function RegionsTab({ ctx, onImport }) {
  const { dept, regions, words, base, lead, role, canOpen, byId, colourOf, health, seen } = ctx;
  const navigate = useNavigate();
  const [view, setView] = useState('status');
  const [editing, setEditing] = useState(false);

  const totals = useMemo(() => {
    const t = { members: 0, groups: 0, colours: { G: 0, Y: 0, R: 0, N: 0 }, fromBot: 0 };
    for (const r of regions) {
      const m = regionMembers(r);
      t.members += m.count;
      if (m.source === 'bot') t.fromBot += 1;
      if (r.group && !r.group.lost) t.groups += 1;
      const c = colourOf(r);
      if (c) t.colours[c.key] += 1;
    }
    return t;
  }, [regions, colourOf]);

  const managers = useMemo(() => {
    const map = new Map();
    for (const r of regions) {
      if (!r.managerId) continue;
      if (!map.has(r.managerId)) map.set(r.managerId, []);
      map.get(r.managerId).push(r);
    }
    return [...map.entries()].map(([id, rs]) => ({ id, member: byId.get(id), regions: rs, members: rs.reduce((s, r) => s + regionMembers(r).count, 0) }))
      .sort((a, b) => b.members - a.members);
  }, [regions, byId]);
  const managerNames = useMemo(() => new Map(managers.map((m) => [m.id, m.member?.name || 'Former member'])), [managers]);

  const todo = useMemo(() => attention(regions, colourOf), [regions, colourOf]);
  const showTodo = lead || role === 'manager';

  if (regions.length === 0) {
    return (
      <Card>
        <SectionTitle icon={LuMap}>No {words.many} yet</SectionTitle>
        <p className="ui-muted" style={{ marginTop: 0 }}>
          {lead ? `Start from December's Health Map (counts, colours, managers and heads), or add ${words.many} one by one in Settings.` : `Your department's leads haven't added any ${words.many} yet.`}
        </p>
        {lead && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn-primary" onClick={onImport}><LuDownload aria-hidden="true" /> Load December's Health Map</button>
            <button type="button" className="btn-secondary" onClick={() => navigate(`${base}?tab=settings`)}>Add {words.many} yourself</button>
          </div>
        )}
      </Card>
    );
  }

  const legend = Object.entries(COLOURS).filter(([k]) => totals.colours[k] > 0);
  return (
    <>
      <div className="region-stats">
        <StatTile icon={LuUsers} label="Community members" value={totals.members}
          hint={totals.fromBot === regions.length ? 'counted by the bot' : totals.fromBot ? `${totals.fromBot} of ${regions.length} counted by the bot, the rest December's` : "December's numbers"} />
        <StatTile icon={LuBot} label={`${words.Many} with a group`} value={`${totals.groups}/${regions.length}`}
          hint={totals.groups === regions.length ? 'All connected' : `${regions.length - totals.groups} to connect`} />
        <StatTile icon={LuTriangleAlert} label={`Red ${words.many}`} value={totals.colours.R} tone={totals.colours.R ? 'danger' : undefined}
          hint={`${totals.colours.G} green · ${totals.colours.Y} yellow · ${totals.colours.N} not started`} />
      </div>

      <div className="region-grid">
        <Card>
          <SectionTitle icon={LuMap} action={editing ? null : (
            <span className="region-map-actions">
              <Segmented label="Colour the map" value={view} onChange={setView} options={[{ value: 'status', label: 'By status' }, { value: 'manager', label: 'By manager' }]} />
              {lead && <button type="button" className="ui-pill-btn" onClick={() => setEditing(true)}><LuMove aria-hidden="true" /> Edit map</button>}
            </span>
          )}>{editing ? 'Edit the map' : `Where each ${words.one} stands`}</SectionTitle>
          {editing ? (
            <RegionMapEditor dept={dept} regions={regions} words={words} onDone={() => setEditing(false)} />
          ) : (
            <>
              <RegionMap regions={regions} base={base} canOpen={canOpen} view={view} managers={managerNames} colourOf={colourOf} custom={dept.regionMap} />
              <div className="region-legend">
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {legend.map(([k, c]) => <Badge key={k} tone={c.tone}>{c.label} · {totals.colours[k]}</Badge>)}
                </span>
                <span>{legendNote(health, seen, words)}</span>
              </div>
            </>
          )}
        </Card>

        {showTodo && (
          <Card>
            <SectionTitle icon={LuTriangleAlert} count={todo.length}>Needs attention</SectionTitle>
            {todo.length === 0 ? <div className="ui-empty">Nothing right now.</div> : todo.slice(0, 8).map(({ region: r, why }) => {
              const c = colourOf(r);
              return (
                <div key={r.id} className="ui-row">
                  <span className="ui-row-icon" data-tone={c?.key === 'R' ? 'danger' : 'info'} aria-hidden="true"><LuMap /></span>
                  <button type="button" className="ui-row-main" onClick={() => navigate(`${base}/${encodeURIComponent(r.id)}`)}>
                    <span className="ui-row-title">{r.name}{managerNames.get(r.managerId) ? ` · ${managerNames.get(r.managerId)}` : ''}</span>
                    <span className="ui-row-sub">{why.filter((w) => !/^Red/.test(w)).join(' · ') || (c?.source === 'december' ? 'Red in December' : 'Red')}</span>
                  </button>
                  {c && <Badge tone={COLOURS[c.key].tone}>{COLOURS[c.key].label}</Badge>}
                </div>
              );
            })}
          </Card>
        )}
      </div>

      {managers.length > 0 && (
        <div className="region-cols" style={{ marginTop: 'var(--space-lg)' }}>
          {managers.map((m) => (
            <Card key={m.id} variant="quiet">
              <div className="ui-row" style={{ padding: 0, border: 0 }}>
                <Avatar member={m.member || { name: '?' }} size={36} />
                <div className="ui-row-main">
                  <span className="ui-row-title">{m.member?.name || 'Former member'}</span>
                  <span className="ui-row-sub">Regional manager · {m.members} members</span>
                </div>
              </div>
              <div className="region-chips">
                {m.regions.map((r) => {
                  const c = colourOf(r);
                  return <Badge key={r.id} tone={c ? COLOURS[c.key].tone : 'neutral'}>{r.name}</Badge>;
                })}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

/** Where the map's colours come from, for this viewer. */
function legendNote(health, seen, words) {
  const until = health?.opensAt ? formatDate(health.opensAt.slice(0, 10)) : '';
  if (!health?.started) return "Colours are December's, set by hand.";
  if (!seen) return `Colours are December's for now. Automatic colours are on trial with the leads until ${until}.`;
  if (!health.open) return `Automatic colours, on trial: only leads and managers see them until ${until}. Open a ${words.one} to see why it has its colour.`;
  return `Automatic colours from the bot's counts and tagged events, updated every night. Open a ${words.one} to see why.`;
}
