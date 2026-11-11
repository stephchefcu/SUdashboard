import { useState } from 'react';

/**
 * Quick add: a new item's form shows only the essentials; everything else sits
 * behind "+ More details" until asked for. When editing (`open`), it's all shown.
 */
export default function MoreDetails({ open = false, children, label = 'More details' }) {
  const [shown, setShown] = useState(false);
  if (open || shown) return children;
  return (
    <button type="button" onClick={() => setShown(true)}
      style={{ alignSelf: 'flex-start', background: 'none', border: '1px dashed var(--border-color, var(--border-subtle))', borderRadius: '10px', padding: '10px 14px', color: 'var(--text-secondary)', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer', width: '100%', textAlign: 'left', margin: '4px 0 12px' }}>
      + {label} <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>— description, people, dates… (optional, add any time)</span>
    </button>
  );
}
