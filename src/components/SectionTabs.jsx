import { NavLink } from 'react-router-dom';

/**
 * Tabs that join related pages under one menu item (Projects | Events,
 * Members | Applications). Each tab keeps its own URL, so Telegram deep links,
 * notifications and bookmarks still land on the right page.
 *
 * @param {{ label: string, tabs: {to: string, label: string, icon?: any, badge?: number}[], children: any }} props
 */
export default function SectionTabs({ label, tabs, children }) {
  return (
    <>
      <nav aria-label={label} style={{ display: 'flex', gap: '6px', marginBottom: 'var(--space-md)', borderBottom: '1px solid var(--border-subtle)', overflowX: 'auto' }}>
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end
            style={({ isActive }) => ({
              display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '10px 14px', marginBottom: '-1px',
              fontSize: '0.88rem', fontWeight: isActive ? 700 : 600, whiteSpace: 'nowrap', textDecoration: 'none',
              color: isActive ? 'var(--accent-start)' : 'var(--text-secondary)',
              borderBottom: `2px solid ${isActive ? 'var(--accent-start)' : 'transparent'}`,
            })}
          >
            {t.icon} {t.label}
            {t.badge > 0 && (
              <span style={{ background: 'var(--accent-start)', color: '#ffffff', borderRadius: '10px', padding: '1px 7px', fontSize: '0.7rem', fontWeight: 700 }}>{t.badge}</span>
            )}
          </NavLink>
        ))}
      </nav>
      {children}
    </>
  );
}
