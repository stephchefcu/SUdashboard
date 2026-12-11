import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LuMapPin, LuBuilding2, LuGraduationCap } from 'react-icons/lu';
import { CardHeader, Tabs } from '../components/ui';
import PageHeader from '../components/PageHeader';
import { useRememberedView } from '../hooks/useRememberedView';
import RegistrationListCard from '../components/settings/RegistrationListCard';
import DepartmentsCard from '../components/settings/DepartmentsCard';
import ApprovalsCard from '../components/settings/ApprovalsCard';
import TemplatesCard from '../components/settings/TemplatesCard';
import EventTypesSettings from '../components/EventTypesSettings';
import NoticesSettings from '../components/NoticesSettings';
import TelegramGroupSettings from '../components/TelegramGroupSettings';
import DepartmentGroups from '../components/DepartmentGroups';
import AdminsSettings from '../components/AdminsSettings';

/**
 * Settings (admins only), in tabs by what you came to change. The tab is in
 * the URL (?tab=…, so a link can open the right one) and remembered in this
 * browser. Every change saves as it's made — there is no Save button.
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

  return (
    <div className="page-container">
      <PageHeader title="Settings" subtitle="Changes save as you make them." />
      <Tabs label="Settings sections" tabs={SETTINGS_TABS} value={current.value} onChange={choose} />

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
            <ApprovalsCard />
            <EventTypesSettings />
            <TemplatesCard />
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
