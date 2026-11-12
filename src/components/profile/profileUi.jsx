// Read-only building blocks for the member profile's info cards. (The edit
// form uses the shared form pieces in ../ui.jsx.)
import { SectionTitle } from '../ui';

const fieldLabel = { fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' };
const fieldValue = { fontWeight: 700, color: 'var(--text-primary)' };

/** One of the three read-only info cards ("About", "Role in the SU", …). */
export function InfoCard({ icon: Icon, title, children }) {
  return (
    <div className="ui-card ui-card-lg" style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%' }}>
      <SectionTitle icon={Icon} style={{ margin: 0 }}>{title}</SectionTitle>
      {children}
    </div>
  );
}

/** A row of label/value pairs inside an InfoCard; `divided` adds the rule above it. */
export function FieldRow({ columns = 2, divided = false, children }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: columns === 1 ? '1fr' : '1fr 1fr', gap: '16px', fontSize: '0.9rem', ...(divided ? { borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' } : {}) }}>
      {children}
    </div>
  );
}

/** A read-only label and value; an empty value shows "—". */
export function Field({ label, value, breakAll = false }) {
  return (
    <div>
      <div style={fieldLabel}>{label}</div>
      <div style={{ ...fieldValue, ...(breakAll ? { wordBreak: 'break-all' } : {}) }}>{value || '—'}</div>
    </div>
  );
}
