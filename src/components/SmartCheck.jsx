import { smartCheck } from '../utils/smart';
import { useAims } from '../hooks/useAims';

/**
 * The SMART check: five letters, lit when that part is there. A nudge only —
 * nothing needs all five. `hints` lists what's still open under the letters.
 */
export default function SmartCheck({ project, hints = false, size = 'md', className = '' }) {
  const aims = useAims();
  const parts = smartCheck(project, aims);
  const done = parts.filter((p) => p.ok).length;
  const open = parts.filter((p) => !p.ok);
  return (
    <div className={`smart-check is-${size} ${className}`.trim()}>
      <div className="smart-check-row">
        <ul className="smart-letters" aria-label={`SMART check: ${done} of 5`}>
          {parts.map((p) => (
            <li key={p.key} className={p.ok ? 'is-ok' : ''} title={`${p.name}: ${p.ok ? 'done' : p.hint}`}>
              <span aria-hidden="true">{p.key}</span>
              <span className="sr-only">{p.name}: {p.ok ? 'done' : `missing — ${p.hint}`}</span>
            </li>
          ))}
        </ul>
        <span className="smart-check-count">{done === 5 ? 'SMART ✓' : `${done} of 5`}</span>
      </div>
      {hints && open.length > 0 && (
        <ul className="smart-hints">
          {open.map((p) => <li key={p.key}><strong>{p.name}:</strong> {p.hint}</li>)}
        </ul>
      )}
    </div>
  );
}
