import { useLocation, useNavigate } from 'react-router-dom';
import { LuLayoutDashboard, LuKanban, LuClock, LuUsers, LuMenu } from 'react-icons/lu';
import { useChatState } from '../context/DataContext';

// Phones only (CSS shows it under 768px): the four places members actually go,
// one thumb-tap away, plus "More" for everything else (opens the drawer).
const TABS = [
  { label: 'Home', icon: LuLayoutDashboard, to: '/app', exact: true },
  { label: 'Projects', icon: LuKanban, to: '/app/projects', also: ['/app/events'], chat: ['projects', 'events'] },
  { label: 'Meetings', icon: LuClock, to: '/app/meetings' },
  { label: 'Team', icon: LuUsers, to: '/app/team', also: ['/app/profile', '/app/departments', '/app/applications'] },
];

export default function MobileTabBar({ onMore }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { unreadChats = {} } = useChatState();
  const isActive = (t) => (t.exact ? pathname === t.to || pathname === `${t.to}/`
    : [t.to, ...(t.also || [])].some((p) => pathname === p || pathname.startsWith(`${p}/`)));
  const unread = (kinds) => Object.keys(unreadChats).some((k) => kinds.some((kind) => k.startsWith(`${kind}_`)));

  return (
    <nav className="mobile-tabbar" aria-label="Main">
      {TABS.map((t) => {
        const Icon = t.icon;
        const active = isActive(t);
        return (
          <button key={t.to} type="button" className={`mobile-tab ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => navigate(t.to)}>
            <span className="mobile-tab-icon"><Icon />{t.chat && unread(t.chat) && <span className="mobile-tab-dot" aria-label="new messages" />}</span>
            <span>{t.label}</span>
          </button>
        );
      })}
      <button type="button" className="mobile-tab" onClick={onMore}>
        <span className="mobile-tab-icon"><LuMenu /></span>
        <span>More</span>
      </button>
    </nav>
  );
}
