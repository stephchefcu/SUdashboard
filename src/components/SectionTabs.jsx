import { Tabs } from './ui';

/**
 * Tabs that join related pages under one menu item (Projects | Events,
 * Members | Applications). Each tab keeps its own URL, so Telegram deep links,
 * notifications and bookmarks still land on the right page. Same tab style as
 * the sections inside a page (ui.jsx Tabs).
 *
 * @param {{ label: string, tabs: {to: string, label: string, icon?: any, badge?: number}[], children: any }} props
 */
export default function SectionTabs({ label, tabs, children }) {
  return (
    <>
      <Tabs label={label} tabs={tabs} />
      {children}
    </>
  );
}
