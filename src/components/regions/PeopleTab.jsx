import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuCheck, LuChevronDown, LuClock, LuUserRound, LuUsers, LuX } from 'react-icons/lu';
import { Avatar, Badge, Card, SectionTitle } from '../ui';
import { useNotify } from '../../context/NotificationContext';
import { regionReportRemindOne } from '../../firebase/regions';
import { COLOURS, isRegionHead, weekLabel } from '../../utils/regions';
import { GOAL_LABEL, canSteer } from '../../utils/regionHealth';
import { LEVELS, headStats, managerStats, managersOf } from '../../utils/regionPeople';
import { RegionFixDialog } from './RegionFixes';

const WEEK = {
  onTime: { icon: LuCheck, tone: 'success', label: 'on time' },
  late: { icon: LuClock, tone: 'warning', label: 'late' },
  missing: { icon: LuX, tone: 'danger', label: 'not sent' },
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Your department → People: everyone sees how the people under them are doing.
 * The head, deputies and admins get each regional manager, opening onto their
 * heads of region; a regional manager gets their own heads of region; a head
 * of region, their own numbers. Worst first (utils/regionPeople.js).
 */
export default function PeopleTab({ ctx }) {
  const { dept, regions, words, lead, me, byId, colourOf, events, reportRules: rules, reports } = ctx;
  const [fix, setFix] = useState(null);
  const opts = useMemo(() => ({ dept, rules, events, reports, colourOf, memberOf: (id) => byId.get(String(id)) || null }), [dept, rules, events, reports, colourOf, byId]);
  const managers = useMemo(() => (lead ? managersOf(regions, opts) : []), [lead, regions, opts]);
  const mine = useMemo(() => (lead ? null : regions.filter((r) => canSteer(r, me, false))), [lead, regions, me]);
  const own = useMemo(() => regions.filter((r) => isRegionHead(r, me)).map((r) => headStats(r, { ...opts, reports: reports?.[r.id] || null })), [regions, me, opts, reports]);
  const team = useMemo(() => (mine?.length ? managerStats(me, mine, opts) : null), [mine, me, opts]);

  return (
    <div className="region-stack">
      {own.length > 0 && (
        <Card role="region" aria-label="How you’re doing">
          <SectionTitle icon={LuUserRound}>How you’re doing</SectionTitle>
          {own.map((h) => <HeadRow key={h.region.id} h={h} ctx={ctx} self />)}
        </Card>
      )}
      {team && (
        <Card variant="primary" role="region" aria-label={`Your heads of ${words.one}`}>
          <SectionTitle icon={LuUsers} count={team.heads.length}>Your heads of {words.one}</SectionTitle>
          <ManagerFacts m={team} words={words} />
          <Heads m={team} ctx={ctx} onFix={setFix} />
        </Card>
      )}
      {lead && (
        <Card variant="primary" role="region" aria-label="Regional managers">
          <SectionTitle icon={LuUsers} count={managers.filter((m) => m.member).length}>Regional managers</SectionTitle>
          {managers.length === 0 && <div className="ui-empty">No {words.many} yet.</div>}
          {managers.map((m) => <ManagerRow key={m.member?.id || 'none'} m={m} ctx={ctx} onFix={setFix} />)}
        </Card>
      )}
      <p className="ui-muted" style={{ margin: 0 }}>
        From weekly reports (the last 8 weeks), the bot’s nightly counts, this month’s goals and events held in the last 30 days.
      </p>
      <RegionFixDialog fix={fix} ctx={ctx} onClose={() => setFix(null)} />
    </div>
  );
}

function ManagerRow({ m, ctx, onFix }) {
  const [open, setOpen] = useState(false);
  const name = m.member?.name || 'No regional manager';
  const level = LEVELS[m.level];
  return (
    <div className="region-person" role="group" aria-label={name}>
      <button type="button" className="region-person-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Avatar member={m.member || { name: '' }} size={40} />
        <span className="ui-row-main">
          <span className="ui-row-title">{name}</span>
          <span className="region-signal-value">{m.member ? (m.why.join(' · ') || plural(m.regions.length, ctx.words.one, ctx.words.many)) : `${plural(m.regions.length, ctx.words.one, ctx.words.many)} with nobody looking after them`}</span>
        </span>
        {m.member && <Badge tone={level.tone}>{level.label}</Badge>}
        <LuChevronDown className="region-person-chevron" aria-hidden="true" />
      </button>
      <ManagerFacts m={m} words={ctx.words} />
      {open && <div className="region-person-body"><Heads m={m} ctx={ctx} onFix={onFix} /></div>}
    </div>
  );
}

function ManagerFacts({ m, words }) {
  const colours = Object.entries(COLOURS).filter(([k]) => m.colours[k] > 0);
  return (
    <div className="region-facts">
      <Fact label={words.Many}>{colours.length ? colours.map(([k, c]) => <Badge key={k} tone={c.tone}>{m.colours[k]} {c.label.toLowerCase()}</Badge>) : m.regions.length}</Fact>
      <Fact label="Reports on time">{m.due ? `${m.onTime} of ${m.due}` : 'None due yet'}</Fact>
      {m.member && <Fact label="Waiting for review">{m.waiting.length ? `${m.waiting.length}${m.waitedDays > 0 ? `, for up to ${plural(m.waitedDays, 'day')}` : ''}` : 'None'}</Fact>}
      <Fact label={`Heads of ${words.one}`}>{m.heads.length} of {m.regions.length}</Fact>
    </div>
  );
}

function Heads({ m, ctx, onFix }) {
  const { words, lead } = ctx;
  return (
    <>
      {m.heads.map((h) => <HeadRow key={h.region.id} h={h} ctx={ctx} />)}
      {m.vacant.map((r) => (
        <div key={r.id} className="region-fix" role="group" aria-label={r.name}>
          <div className="region-fix-head">
            <span className="ui-row-main"><span className="ui-row-title">{r.name}</span><span className="region-signal-value">No head of {words.one}</span></span>
            {lead && <button type="button" className="ui-pill-btn" onClick={() => onFix({ kind: 'head', regionId: r.id })}>Pick a head</button>}
          </div>
        </div>
      ))}
    </>
  );
}

/** One head of region. `self` = their own numbers: no verdict, no Remind. */
function HeadRow({ h, ctx, self = false }) {
  const { base, byId, lead, me, reportRules: rules } = ctx;
  const { notify } = useNotify();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const { region: r } = h;
  const member = byId.get(h.headId);
  const level = LEVELS[h.level];
  const remind = async () => {
    setBusy(true);
    try {
      const res = await regionReportRemindOne(r.id);
      notify(`Reminded ${res?.name || member?.name} on Telegram.`, 'success');
    } catch (err) {
      notify(err?.message || 'That didn’t work — please try again.', 'error');
    } finally { setBusy(false); }
  };
  return (
    <div className="region-fix" data-person="" role="group" aria-label={`${member?.name || 'Head'}, ${r.name}`}>
      <div className="region-fix-head">
        <Avatar member={member} size={32} />
        <button type="button" className="ui-row-main" onClick={() => navigate(`${base}/${encodeURIComponent(r.id)}`)}>
          <span className="ui-row-title">{self ? r.name : `${member?.name} · ${r.name}`}</span>
          {!self && h.why.length > 0 && <span className="region-signal-value">{h.why.join(' · ')}</span>}
        </button>
        {!self && <Badge tone={level.tone}>{level.label}</Badge>}
      </div>
      <div className="region-facts">
        {rules.on && (
          <Fact label="Reports on time">
            {h.due ? <>{h.onTime} of {h.due}<Weeks weeks={h.weeks} /></> : 'None due yet'}
          </Fact>
        )}
        <Fact label="In the group">{/^After the first night/.test(h.posting.value) ? 'Not known yet' : h.posting.value}</Fact>
        <Fact label="This month’s goal">
          {h.goal.goal ? <>{h.goal.end ?? '—'} of {h.goal.goal} <Badge tone={GOAL_LABEL[h.goal.status].tone}>{GOAL_LABEL[h.goal.status].label}</Badge></> : 'Not set'}
        </Fact>
        <Fact label="Events, 30 days">{h.events}</Fact>
      </div>
      {!self && h.owed.length > 0 && canSteer(r, me, lead) && (
        <div className="region-fix-actions"><button type="button" className="ui-pill-btn" onClick={remind} disabled={busy}>{busy ? '…' : 'Remind'}</button></div>
      )}
    </div>
  );
}

const Fact = ({ label, children }) => (
  <div className="region-fact"><span className="ui-field-label">{label}</span><span className="region-fact-value">{children}</span></div>
);

/** The last weeks' reports as small squares, oldest first. */
function Weeks({ weeks }) {
  const text = weeks.map((w) => `${weekLabel(w.week)}: ${WEEK[w.state].label}`).join(', ');
  return (
    <span className="region-weeks" role="img" aria-label={text}>
      {weeks.map((w) => { const { icon: Icon, tone, label } = WEEK[w.state]; return <span key={w.week} data-tone={tone} title={`${weekLabel(w.week)}: ${label}`}><Icon aria-hidden="true" /></span>; })}
    </span>
  );
}
