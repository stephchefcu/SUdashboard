import { useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { LuLandmark, LuToggleRight } from 'react-icons/lu';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import { Card, CardHeader, Tabs, PageSkeleton } from '../components/ui';
import { useSession, usePeople, useWork } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { useRememberedView } from '../hooks/useRememberedView';
import RegionsTab from '../components/regions/RegionsTab';
import RegionPage from '../components/regions/RegionPage';
import PeopleTab from '../components/regions/PeopleTab';
import TeamTab from '../components/regions/TeamTab';
import SettingsTab from '../components/regions/SettingsTab';
import ReportsTab from '../components/regions/ReportsTab';
import GrowthTab from '../components/regions/GrowthTab';
import {
  toolDepartments, hasRegions, canHaveRegions, canLead, roleIn, unitWords, planDecemberImport, regionMembers,
} from '../utils/regions';
import { useRegions, useRegionReports, createRegions, setDeptFeatures } from '../firebase/regions';
import { healthState, seesHealth, regionHealth, reportRules, canSteer } from '../utils/regionHealth';

const BASE = '/app/your-department';

/**
 * "Your department" — tools for departments that have them (departments.features,
 * switched on by admins). Members of such a department see their own; admins
 * see the departments a tool is made for (TOOL_DEPARTMENTS — regions: Foreign
 * Affairs only), with a switcher, and can do what a head does.
 * Foreign Affairs' regions are the first tool: Regions | Reports | People |
 * Growth | Team | Settings, and a page per region (/app/your-department/:regionId).
 * Reports and People show for leads, regional managers and heads of region.
 */
export default function YourDepartment() {
  const { regionId } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { notify } = useNotify();
  const { currentUser } = useSession();
  const { members = [], departments = [] } = usePeople();
  const { events = [] } = useWork();
  const isAdmin = currentUser?.isAdmin === true;

  const choices = useMemo(() => toolDepartments(currentUser, departments, isAdmin), [currentUser, departments, isAdmin]);
  const [remembered, remember] = useRememberedView('yourdept:dept', null, choices.map((d) => d.id));
  const wanted = params.get('dept') || remembered;
  const dept = choices.find((d) => d.id === wanted) || choices[0] || null;

  const { regions } = useRegions(dept && hasRegions(dept) ? dept.id : null);
  const tabParam = params.get('tab');
  const lead = !!dept && canLead(dept, currentUser, isAdmin);
  const rules = useMemo(() => reportRules(dept), [dept]);
  // Weekly reports (phase 3): only the regions this person may read — the rules refuse the rest.
  const myIds = useMemo(() => [currentUser?.id, currentUser?.uid].filter(Boolean).map(String), [currentUser]);
  const readable = useMemo(() => (!rules.on || !regions ? [] : regions
    .filter((r) => lead || canSteer(r, currentUser, lead) || (r.headId && myIds.includes(String(r.headId))))
    .map((r) => r.id)), [rules.on, regions, lead, currentUser, myIds]);
  const reports = useRegionReports(readable);
  const reviews = !reports || !regions ? 0 : regions.filter((r) => canSteer(r, currentUser, lead))
    .reduce((n, r) => n + (reports[r.id] || []).filter((x) => x.status === 'sent').length, 0);
  const showReports = lead || readable.length > 0;
  // People: how those under you are doing — leads, regional managers, and a head of region's own numbers.
  const showPeople = lead || (regions || []).some((r) => canSteer(r, currentUser, false) || (r.headId && myIds.includes(String(r.headId))));
  const tabs = [
    { value: 'regions', label: unitWords(dept).Many },
    ...(showReports ? [{ value: 'reports', label: 'Reports', badge: reviews }] : []),
    ...(showPeople ? [{ value: 'people', label: 'People' }] : []),
    { value: 'growth', label: 'Growth' },
    { value: 'team', label: 'Team' },
    ...(lead ? [{ value: 'settings', label: 'Settings' }] : []),
  ];
  const [savedTab, setTab] = useRememberedView('yourdept:tab', 'regions', tabs.map((t) => t.value));
  // A link's ?tab= wins (also when it changes while the page is open); otherwise the remembered tab.
  const tab = tabs.some((t) => t.value === tabParam) ? tabParam : (tabs.some((t) => t.value === savedTab) ? savedTab : 'regions');
  const [plan, setPlan] = useState(null);
  const [importing, setImporting] = useState(false);

  const ctx = useMemo(() => {
    if (!dept) return null;
    const list = regions || [];
    const people = members.filter((m) => m && m.department === dept.name && String(m.status || '').toLowerCase() !== 'archived')
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    const byId = new Map();
    members.forEach((m) => { if (m?.id) byId.set(String(m.id), m); if (m?.uid) byId.set(String(m.uid), m); });
    const role = roleIn(dept, list, currentUser);
    const myIds = [currentUser?.id, currentUser?.uid].filter(Boolean);
    // A head of region opens only their own region; everyone else in the department, all.
    const onlyOwn = !isAdmin && role === 'regionHead';
    const isLead = canLead(dept, currentUser, isAdmin);
    // Phase 2: automatic colours — for leads and managers during the trial, then everyone.
    const health = healthState(dept);
    const seen = seesHealth(health, { lead: isLead, role });
    const healthById = new Map(list.map((r) => [r.id, regionHealth(r, { dept, events, seen })]));
    const healthOf = (r) => healthById.get(r.id) ?? regionHealth(r, { dept, events, seen });
    return {
      dept, regions: list, people, allMembers: members, byId, words: unitWords(dept), base: BASE,
      isAdmin, lead: isLead, role, me: currentUser,
      canOpen: (r) => !onlyOwn || myIds.includes(r.headId),
      health, seen, healthOf,
      colourOf: (r) => { const h = healthOf(r); return h && h.key ? h : null; },
      events, reportRules: rules, reports,
    };
  }, [dept, regions, members, currentUser, isAdmin, events, rules, reports]);

  if (choices.length === 0) return <Navigate to="/app" replace />;
  if (!dept || !ctx) return <PageSkeleton cards={2} />;

  const pickDept = (id) => {
    remember(id);
    const next = new URLSearchParams(params);
    next.set('dept', id);
    setParams(next, { replace: true });
    if (regionId) navigate(`${BASE}?dept=${encodeURIComponent(id)}`);
  };
  const switcher = isAdmin && choices.length > 1 ? (
    <select className="form-select ui-filter-select" aria-label="Department" value={dept.id} onChange={(e) => pickDept(e.target.value)} style={{ minWidth: 200 }}>
      {choices.map((d) => <option key={d.id} value={d.id}>{d.name}{hasRegions(d) ? '' : ' (off)'}</option>)}
    </select>
  ) : null;

  // An admin looking at a department that has no tools yet.
  if (!hasRegions(dept)) {
    return (
      <div style={{ animation: 'fadeIn 0.3s ease' }}>
        <PageHeader title={dept.name} subtitle="Your department · no tools switched on" actions={switcher} />
        <Card>
          <CardHeader icon={LuToggleRight} subtitle={`Turn on regions and ${dept.name}'s members get “Your department” in their menu: a live map of their regions, kept up to date by the SU bot.`}
            action={isAdmin && canHaveRegions(dept) ? <button type="button" className="btn-primary" onClick={() => setDeptFeatures(dept.id, [...(dept.features || []), 'regions']).then(() => notify(`Regions are on for ${dept.name}.`, 'success'), (err) => notify(err?.message || 'Could not save.', 'error'))}>Turn on regions</button> : null}>
            Regions are off for {dept.name}
          </CardHeader>
        </Card>
      </div>
    );
  }
  if (regions === null) return <PageSkeleton cards={2} />;

  const openImport = () => setPlan(planDecemberImport({ dept, members, existing: regions }));
  const runImport = async () => {
    if (!plan?.regions.length) { setPlan(null); return; }
    setImporting(true);
    try {
      await createRegions(plan.regions, currentUser?.uid || currentUser?.id);
      notify(`${plan.regions.length} regions loaded from December's map.`, 'success');
      setPlan(null);
    } catch (err) {
      notify(err?.message || 'Could not load them. Try again.', 'error');
    } finally { setImporting(false); }
  };

  if (regionId) {
    return <RegionPage ctx={ctx} region={regions.find((r) => r.id === regionId)} />;
  }

  const total = regions.reduce((s, r) => s + regionMembers(r).count, 0);
  const subtitle = ['Your department', `${regions.length} ${regions.length === 1 ? ctx.words.one : ctx.words.many}`, regions.length ? `${total} community members` : null].filter(Boolean).join(' · ');
  return (
    <div style={{ animation: 'fadeIn 0.3s ease' }}>
      <PageHeader title={dept.name} subtitle={subtitle} actions={switcher} />
      <Tabs label={dept.name} tabs={tabs} value={tab} onChange={(t) => { setTab(t); if (tabParam) { const n = new URLSearchParams(params); n.delete('tab'); setParams(n, { replace: true }); } }} />
      <div style={{ marginTop: 'var(--space-lg)' }}>
        {tab === 'team' ? <TeamTab ctx={ctx} />
          : tab === 'settings' && lead ? <SettingsTab ctx={ctx} onImport={openImport} />
            : tab === 'reports' && showReports ? <ReportsTab ctx={ctx} reports={reports} />
              : tab === 'people' && showPeople ? <PeopleTab ctx={ctx} />
                : tab === 'growth' ? <GrowthTab ctx={ctx} />
                  : <RegionsTab ctx={ctx} onImport={openImport} />}
      </div>

      <Modal isOpen={!!plan} onClose={() => !importing && setPlan(null)} title="Load December's Health Map" subtitle="The map the Foreign Affairs team made by hand. The bot's own counts take over region by region.">
        {plan && (
          <div>
            <p className="ui-muted" style={{ marginTop: 0 }}>
              {plan.regions.length ? `${plan.regions.length} regions with their December counts and colours.` : 'Every region is already here.'}
              {plan.skipped > 0 && ` ${plan.skipped} already here — left as they are.`}
            </p>
            {plan.unmatched.length > 0 && (
              <>
                <p className="ui-muted">These people couldn't be matched to one member, so their places stay empty — pick them in the Team tab afterwards:</p>
                <ul className="region-steps" style={{ marginBottom: 12 }}>
                  {plan.unmatched.map((u) => <li key={`${u.region}-${u.role}`}>{u.region}: {u.role.toLowerCase()} “{u.name}”</li>)}
                </ul>
              </>
            )}
            <div className="ui-form-actions">
              <button type="button" className="btn-secondary" onClick={() => setPlan(null)} disabled={importing}>Cancel</button>
              <button type="button" className="btn-primary" onClick={runImport} disabled={importing || !plan.regions.length}>
                <LuLandmark aria-hidden="true" /> {importing ? 'Loading…' : `Load ${plan.regions.length} regions`}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
