import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { LuUsers, LuMessageSquare, LuUserCheck, LuTrendingUp, LuBot, LuCalendarDays, LuKanban, LuHistory, LuLock, LuExternalLink } from 'react-icons/lu';
import RegionHealthCard from './RegionHealthCard';
import RegionNotes from './RegionNotes';
import RegionReportsCard from './RegionReportsCard';
import PageHeader from '../PageHeader';
import { Card, SectionTitle, StatTile, Badge, Breadcrumb, Field, FieldRow } from '../ui';
import { useWork } from '../../context/DataContext';
import { useNotify } from '../../context/NotificationContext';
import { COLOURS, regionMembers, countGap, growth, itemsOfRegion } from '../../utils/regions';
import { canSteer, goalOf, monthOf, tashkentDay } from '../../utils/regionHealth';
import { regionGroupLink, regionGroupUnlink, updateRegion, useRegionNotes } from '../../firebase/regions';
import { formatDate } from '../../utils/helpers';

const day = (iso) => (iso ? formatDate(String(iso).slice(0, 10)) : '');
const daysAgo = (d) => (d ? Math.round((Date.now() - Date.parse(`${d}T12:00:00+05:00`)) / 864e5) : null);

/** One region: its numbers, its community group, its people, its projects and events. */
export default function RegionPage({ ctx, region }) {
  const { dept, words, base, lead, byId, people, canOpen, colourOf, healthOf, seen, me, reportRules, reports } = ctx;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const openWeek = /^\d{4}-\d{2}-\d{2}$/.test(params.get('report') || '') ? params.get('report') : null;
  const { notify, confirm } = useNotify();
  const { projects = [], events = [] } = useWork();
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  // Notes (and the reasons for colours set by hand): only for those who steer the region.
  const notes = useRegionNotes(region?.id, !!region && canSteer(region, me, lead) && canOpen(region));

  const items = useMemo(() => [
    ...itemsOfRegion(projects, region?.id).map((p) => ({ ...p, kind: 'project' })),
    ...itemsOfRegion(events, region?.id).map((e) => ({ ...e, kind: 'event' })),
  ].filter((x) => !['denied', 'cancelled'].includes(String(x.status || '').toLowerCase()))
    .sort((a, b) => String(b.date || b.dueDate || '').localeCompare(String(a.date || a.dueDate || ''))), [projects, events, region?.id]);

  const crumbs = [{ label: 'Your department', to: base }];
  if (!region) {
    return (<div><Breadcrumb items={crumbs} current={words.One} /><PageHeader title={`${words.One} not found`} subtitle={`It may have been removed from ${dept.name}.`} /></div>);
  }
  if (!canOpen(region)) {
    return (
      <div>
        <Breadcrumb items={crumbs} current={region.name} />
        <PageHeader title={region.name} subtitle={dept.name} />
        <Card><SectionTitle icon={LuLock}>Only your own {words.one}</SectionTitle><p className="ui-muted">Heads of {words.many} see the whole map, but open only their own {words.one}.</p></Card>
      </div>
    );
  }

  const colour = colourOf(region);
  const health = healthOf(region);
  const steer = canSteer(region, me, lead);
  const members = regionMembers(region);
  const gap = countGap(region);
  const g = growth(region);
  const w = region.last7;
  const manager = byId.get(region.managerId);
  const head = byId.get(region.headId);
  // Kept from night to night by the bot (headSeen); the 7-day count as a fallback.
  const headSeenDay = region.headSeen && region.headSeen.headId === region.headId ? region.headSeen.day : w?.headLastPosted;
  const headDays = daysAgo(headSeenDay);
  const writer = !!region.headId && [me?.id, me?.uid].filter(Boolean).map(String).includes(String(region.headId));
  const goal = goalOf(region, monthOf(tashkentDay()));

  const connect = async () => {
    setBusy(true);
    try {
      setLink(await regionGroupLink(region.id));
    } catch (err) {
      notify(err?.message || 'Could not make the link. Try again.', 'error');
    } finally { setBusy(false); }
  };
  const disconnect = async () => {
    if (!await confirm({ title: `Disconnect ${region.name}'s group?`, message: 'The bot leaves the group and stops counting it. The numbers so far stay.', confirmText: 'Disconnect', tone: 'danger' })) return;
    setBusy(true);
    try {
      await regionGroupUnlink(region.id);
      notify('Disconnected. The bot has left the group.', 'success');
    } catch (err) {
      notify(err?.message || 'Could not disconnect. Try again.', 'error');
    } finally { setBusy(false); }
  };
  const setPerson = async (field, id) => {
    try {
      await updateRegion(region.id, { [field]: id || null });
      notify('Saved.', 'success');
    } catch (err) {
      notify(err?.message || 'Could not save.', 'error');
    }
  };
  const options = people.map((m) => ({ id: m.id, name: m.name }));

  return (
    <div style={{ animation: 'fadeIn 0.3s ease' }}>
      <Breadcrumb items={crumbs} current={region.name} />
      <PageHeader
        title={region.name}
        subtitle={`${dept.name} · ${manager ? `managed by ${manager.name}` : 'no regional manager yet'}`}
        actions={colour ? <Badge tone={COLOURS[colour.key].tone}>{COLOURS[colour.key].label}{colour.source === 'december' ? ' · December' : colour.source === 'override' ? ' · set by hand' : ''}</Badge> : null}
      />

      <div className="region-stats">
        <StatTile icon={LuUsers} label="Members" value={members.count}
          hint={[members.source === 'bot' ? `counted by the bot${region.countedAt ? ` · ${day(region.countedAt)}` : ''}` : members.source === 'december' ? "December's number" : 'Not counted yet', goal ? `goal ${goal} this month` : null].filter(Boolean).join(' · ')} />
        <StatTile icon={LuTrendingUp} label="Growth" value={g ? `${g.pct > 0 ? '+' : ''}${g.pct}%` : '—'}
          tone={g ? (g.pct > 0 ? 'success' : g.pct < 0 ? 'danger' : undefined) : undefined}
          hint={g ? `${g.from} → ${g.to} since ${g.since === 'December' ? 'December' : day(g.since)}` : 'Needs a starting number'} />
        <StatTile icon={LuMessageSquare} label="Messages, last 7 days" value={w ? w.messages : '—'}
          hint={w ? `${w.posters} people posted · active ${w.activeDays} of 7 days` : 'After the first night with the bot'} />
        <StatTile icon={LuUserCheck} label="Head of region posted" value={!w ? '—' : headDays == null ? 'Not lately' : headDays <= 0 ? 'Today' : `${headDays} days ago`}
          tone={w && (headDays == null || headDays > 14) ? 'danger' : w && headDays > 7 ? 'warning' : undefined}
          hint={head ? head.name : 'No head of region'} />
      </div>
      {gap && (
        <div className="ui-notice" data-tone="info" style={{ marginBottom: 'var(--space-lg)' }}>
          The bot counts {gap.bot} members; December's map said {gap.december}. December's number may have been counted another way — growth is measured from the bot's own counts from now on.
        </div>
      )}

      <div className="region-grid">
        <div className="region-stack">
          {seen && health?.signals && <RegionHealthCard region={region} health={health} steer={steer} ctx={ctx} notes={notes} />}
          {reportRules?.on && (writer || steer) && (
            <RegionReportsCard region={region} ctx={ctx} reports={reports?.[region.id] ?? null} openWeek={openWeek}
              onOpened={() => { const n = new URLSearchParams(params); n.delete('report'); setParams(n, { replace: true }); }} />
          )}
          <Card>
            <SectionTitle icon={LuBot}>Community group</SectionTitle>
            {region.group ? (
              <>
                <div className="ui-row">
                  <div className="ui-row-main">
                    <span className="ui-row-title">{region.group.title || 'The group'}</span>
                    <span className="ui-row-sub">Connected {day(region.group.linkedAt)}{byId.get(region.group.linkedBy) ? ` by ${byId.get(region.group.linkedBy).name}` : ''}</span>
                  </div>
                  {region.group.lost ? <Badge tone="danger">Bot removed</Badge> : region.group.botAdmin ? <Badge tone="success">Counting</Badge> : <Badge tone="warning">Not an admin</Badge>}
                </div>
                {region.group.botAdmin === false && !region.group.lost && <p className="ui-muted">Make the bot an admin in the group (it needs no rights) — otherwise it can't see joins and activity.</p>}
                {region.group.lost && <p className="ui-muted">Someone removed the bot from the group. Connect it again, or disconnect to stop counting.</p>}
                <p className="ui-muted">The bot counts members, joins and activity every night. It posts nothing in the group and never keeps what people write.</p>
                {lead && <button type="button" className="btn-secondary" onClick={disconnect} disabled={busy}>Disconnect</button>}
              </>
            ) : (
              <>
                <p className="ui-muted" style={{ marginTop: 0 }}>Not connected yet. Until it is, the map shows December's numbers.</p>
                {lead && !link && <button type="button" className="btn-primary" onClick={connect} disabled={busy}>Connect group</button>}
                {lead && link && (
                  <>
                    <ol className="region-steps">
                      <li>Open the link in Telegram — yours, or the head of region's.</li>
                      <li>Choose <b>{region.name}</b>'s community group and add the bot as an admin.</li>
                      <li>That's it — you'll get a message from the bot. The link works once, for 30 minutes, from any Telegram account (it tells you who added it).</li>
                    </ol>
                    {link.code && link.url && (
                      <p className="ui-muted">
                        Bot already in the group, or it greeted the group with “Set up”? Send this in the group, from any account:{' '}
                        <code className="ui-tag">/start{link.botUsername ? `@${link.botUsername}` : ''} {link.code}</code>
                      </p>
                    )}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                      {link.url
                        ? <a className="btn-primary" href={link.url} target="_blank" rel="noopener noreferrer"><LuExternalLink aria-hidden="true" /> Add the bot to the group</a>
                        : <code className="ui-tag">/start {link.code}</code>}
                      <button type="button" className="btn-secondary" onClick={() => setLink(null)}>Done</button>
                    </div>
                  </>
                )}
                {!lead && <p className="ui-muted">The department's head or a deputy connects it.</p>}
              </>
            )}
          </Card>

          <Card>
            <SectionTitle icon={LuKanban} count={items.length}>Projects and events in {region.name}</SectionTitle>
            {items.length === 0 ? <div className="ui-empty">None yet. Pick {region.name} in a project's or event's “{words.One}” field and it shows here.</div> : items.slice(0, 12).map((x) => (
              <div key={`${x.kind}-${x.id}`} className="ui-row">
                <span className="ui-row-icon" aria-hidden="true">{x.kind === 'event' ? <LuCalendarDays /> : <LuKanban />}</span>
                <button type="button" className="ui-row-main" onClick={() => navigate(x.kind === 'project' ? `/app/projects/${encodeURIComponent(x.id)}` : `/app/events?open=${encodeURIComponent(x.id)}`)}>
                  <span className="ui-row-title">{x.title || 'Untitled'}</span>
                  <span className="ui-row-sub">{x.kind === 'event' ? `Event${x.category ? ` · ${x.category}` : ''}${x.date ? ` · ${formatDate(x.date)}` : ''}` : `Project${x.dueDate ? ` · due ${formatDate(x.dueDate)}` : ''}`}</span>
                </button>
                <Badge status={x.status || (x.kind === 'event' ? 'upcoming' : 'todo')} />
              </div>
            ))}
          </Card>
        </div>

        <div className="region-stack">
          <Card>
            <SectionTitle icon={LuUsers}>People</SectionTitle>
            {lead ? (
              <FieldRow min={160}>
                <Field label="Regional manager">
                  <select className="form-select" value={region.managerId || ''} onChange={(e) => setPerson('managerId', e.target.value)}>
                    <option value="">No one yet</option>
                    {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </Field>
                <Field label="Head of region">
                  <select className="form-select" value={region.headId || ''} onChange={(e) => setPerson('headId', e.target.value)}>
                    <option value="">No one yet</option>
                    {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </Field>
              </FieldRow>
            ) : (
              <>
                <div className="ui-row"><div className="ui-row-main"><span className="ui-row-title">{manager?.name || 'No one yet'}</span><span className="ui-row-sub">Regional manager</span></div></div>
                <div className="ui-row"><div className="ui-row-main"><span className="ui-row-title">{head?.name || 'No one yet'}</span><span className="ui-row-sub">Head of region</span></div></div>
              </>
            )}
            {lead && options.length === 0 && <p className="ui-muted">Add people to {dept.name} first (Team tab).</p>}
          </Card>

          {steer && <RegionNotes region={region} ctx={ctx} notes={notes} />}

          {Array.isArray(region.weekly) && region.weekly.length > 1 && (
            <Card>
              <SectionTitle icon={LuTrendingUp}>Members by week</SectionTitle>
              <div className="region-bars" role="img" aria-label={`Members by week: ${region.weekly.map((x) => x.members).join(', ')}`}>
                {region.weekly.slice(-8).map((x) => {
                  const max = Math.max(...region.weekly.slice(-8).map((y) => y.members), 1);
                  return <div key={x.week}><span>{x.members}</span><span className="bar" style={{ height: `${Math.max(4, (x.members / max) * 80)}px` }} /><span>{formatDate(x.week, { day: 'numeric', month: 'short' })}</span></div>;
                })}
              </div>
            </Card>
          )}

          {region.december && (
            <Card variant="quiet">
              <SectionTitle icon={LuHistory}>December, by hand</SectionTitle>
              <div className="ui-row"><div className="ui-row-main"><span className="ui-row-title">{region.december.members} members</span><span className="ui-row-sub">{region.december.october != null ? `${region.december.october} in October` : 'No October count'}</span></div>
                {COLOURS[region.december.colour] && <Badge tone={COLOURS[region.december.colour].tone}>{COLOURS[region.december.colour].label}</Badge>}</div>
              <div className="ui-row"><div className="ui-row-main"><span className="ui-row-sub">On December's map: manager {region.december.manager || '—'}, head {region.december.head || '—'}</span></div></div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
