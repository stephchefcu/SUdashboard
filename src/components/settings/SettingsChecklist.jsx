import { useState } from 'react';
import { LuListChecks, LuArrowRight } from 'react-icons/lu';
import { Collapsible, Badge } from '../ui';

const SHOW = 5;

/**
 * Settings' "To set up" card (items from settingsChecklist): what's missing,
 * each with Open, which goes to the card that fixes it. Nothing at all when
 * everything's set up.
 */
export default function SettingsChecklist({ items, onOpen }) {
  const [all, setAll] = useState(false);
  if (!items || items.length === 0) return null;
  const shown = all ? items : items.slice(0, SHOW);
  return (
    <div style={{ marginBottom: 'var(--space-md)' }}>
      <Collapsible id="settings-checklist" icon={LuListChecks} title="To set up" count={items.length}>
        {shown.map((it) => (
          <div key={it.key} className="ui-row">
            <div className="ui-row-main">
              <span className="ui-row-title" style={{ whiteSpace: 'normal' }}>
                {it.title}{it.tone === 'warning' && <> <Badge tone="warning">Needed</Badge></>}
              </span>
              <span className="ui-row-sub" style={{ whiteSpace: 'normal' }}>{it.detail}</span>
            </div>
            <button type="button" className="btn-secondary ui-btn-sm" onClick={() => onOpen(it)} aria-label={`Open: ${it.title}`}>
              Open <LuArrowRight aria-hidden="true" />
            </button>
          </div>
        ))}
        {items.length > SHOW && (
          <button type="button" className="ui-link" onClick={() => setAll((v) => !v)}>
            {all ? 'Show less' : `Show ${items.length - SHOW} more`}
          </button>
        )}
      </Collapsible>
    </div>
  );
}
