import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../firebase/config';
import { usePeople } from '../context/DataContext';
import { settingsChecklist, countByTab } from '../utils/settingsChecklist';
import SettingsChecklist from '../components/settings/SettingsChecklist';
import { LuMapPin, LuBuilding2, LuGraduationCap } from 'react-icons/lu';
import { CardHeader, Tabs } from '../components/ui';
import PageHeader from '../components/PageHeader';
import { useRememberedView } from '../hooks/useRememberedView';
import RegistrationListCard from '../components/settings/RegistrationListCard';
import DepartmentsCard from '../components/settings/DepartmentsCard';
import ApprovalsCard from '../components/settings/ApprovalsCard';
import TemplatesCard from '../components/settings/TemplatesCard';
import AimsCard from '../components/settings/AimsCard';
import CalendarsCard from '../components/settings/CalendarsCard';
import EventTypesSettings from '../components/EventTypesSettings';
import NoticesSettings from '../components/NoticesSettings';
import TelegramGroupSettings from '../components/TelegramGroupSettings';
import DepartmentGroups from '../components/DepartmentGroups';
import AdminsSettings from '../components/AdminsSettings';

/**
 * Settings (admins only), in tabs by what you came to change. The tab is in
 * the URL (?tab=…, so a link can open the right one) and remembered in this
 * browser. Every change saves as it's made — there is no Save button.
 * Above the tabs, "To set up" lists what's missing (settingsChecklist), and
 * each tab shows how many of those it holds.
 */
const SETTINGS_TABS = [
  { value: 'organisation', label: 'Organisation' },
  { value: 'workflow', label: 'Workflow' },
  { value: 'admins', label: 'Admins' },
  { value: 'telegram', label: 'Notices and Telegram' },
  { value: 'term', label: 'End of term' },
];
const TAB_VALUES = SETTINGS_TABS.map((t) => t.value);

const GRID = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '24px', alignItems: 'start' };

export default function Settings() {
  const [params, setParams] = useSearchParams();
  const fromUrl = TAB_VALUES.includes(params.get('tab')) ? params.get('tab') : undefined;
  const [tab, setTab] = useRememberedView('settings:tab', 'organisation', TAB_VALUES, fromUrl);
  // A link to another tab while the page is open (a breadcrumb, the bell).
  useEffect(() => { if (fromUrl && fromUrl !== tab) setTab(fromUrl); }, [fromUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (v) => {
    setTab(v);
    setParams((p) => { const next = new URLSearchParams(p); next.set('tab', v); return next; }, { replace: true });
  };
  const current = SETTINGS_TABS.find((t) => t.value === tab) || SETTINGS_TABS[0];

  // The department groups' mirror (no chat ids), read once: whether a headed
  // department has its Telegram group yet. null while loading = no such items.
  const { members = [], departments = [], settings = {} } = usePeople();
  const [groups, setGroups] = useState(null);
  useEffect(() => {
    if (!db) return undefined;
    let live = true;
    getDocs(collection(db, 'tgGroupInfo'))
      .then((snap) => { if (live) setGroups(snap.docs.map((d) => d.data())); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  const checklist = useMemo(() => settingsChecklist({ members, departments, settings, groups }), [members, departments, settings, groups]);
  const perTab = countByTab(checklist);
  const tabs = SETTINGS_TABS.map((t) => ({ ...t, badge: perTab[t.value] || 0 }));

  // "Open" on a checklist item: its tab, then its card scrolled to and flashed.
  const [focus, setFocus] = useState(null);
  const open = (item) => { choose(item.tab); setFocus({ card: item.card, at: Date.now() }); };
  useEffect(() => {
    if (!focus) return undefined;
    const el = Array.from(document.querySelectorAll('[role="tabpanel"] .ui-card'))
      .find((c) => c.querySelector('h3')?.textContent.trim() === focus.card);
    if (!el) return undefined;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el.setAttribute('data-flash', 'true');
    const t = setTimeout(() => el.removeAttribute('data-flash'), 1700);
    return () => clearTimeout(t);
  }, [focus, tab]);

  return (
    <div className="page-container">
      <PageHeader title="Settings" subtitle="Changes save as you make them." />
      <SettingsChecklist items={checklist} onOpen={open} />
      <Tabs label="Settings sections" tabs={tabs} value={current.value} onChange={choose} />

      <div role="tabpanel" aria-label={current.label} style={GRID}>
        {current.value === 'organisation' && (
          <>
            <DepartmentsCard />
            <RegistrationListCard kind="cities" field="city" noun="city" nouns="cities" icon={LuMapPin}
              title="Cities" subtitle="Offered in the sign-up form" placeholder="Add city (e.g. Karshi)…" />
            <RegistrationListCard kind="branches" field="branch" noun="campus" nouns="campuses" icon={LuBuilding2}
              title="Branches and campuses" subtitle="Offered in the sign-up form" placeholder="Add campus (e.g. East Wing)…" />
          </>
        )}

        {current.value === 'workflow' && (
          <>
            <AimsCard />
            <ApprovalsCard />
            <EventTypesSettings />
            <TemplatesCard />
            <CalendarsCard />
          </>
        )}

        {current.value === 'admins' && <AdminsSettings />}

        {current.value === 'telegram' && (
          <>
            <NoticesSettings />
            <TelegramGroupSettings />
            <DepartmentGroups canManage />
          </>
        )}

        {current.value === 'term' && (
          <div className="ui-card ui-card-lg" style={{ display: 'flex', flexDirection: 'column' }}>
            <CardHeader icon={LuGraduationCap} subtitle="Summary, archive finished work, hand over roles">End of term</CardHeader>
            <p style={{ margin: '0 0 12px', fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              A printable summary of the term, one click to archive everything finished, and a guided way to pass each role to the new board.
            </p>
            <Link to="/app/handover" className="btn-primary" style={{ alignSelf: 'flex-start', textDecoration: 'none' }}>Open term handover →</Link>
          </div>
        )}
      </div>
    </div>
  );
}
