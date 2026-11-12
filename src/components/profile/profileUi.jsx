// Small building blocks shared by the member profile's cards and edit form
// (src/pages/MemberProfile.jsx), so each card / section only says what it shows.

const fieldLabel = { fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' };
const fieldValue = { fontWeight: 700, color: 'var(--text-primary)' };

/** One of the three read-only info cards ("1. Identity & Contact", …). */
export function InfoCard({ icon: Icon, title, children }) {
  return (
    <div className="glass-panel" style={{ padding: '28px', borderRadius: '20px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '18px', height: '100%' }}>
      <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
        <Icon style={{ color: 'var(--accent-start)', fontSize: '1.3rem' }} /> {title}
      </h3>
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

/** One numbered section of the edit form ("1. Identity & Contact", …). */
export function EditSection({ title, children }) {
  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '20px', padding: '32px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', margin: 0, fontFamily: 'var(--font-heading)' }}>
        {title}
      </h3>
      {children}
    </div>
  );
}

/** Two form fields side by side. */
export function FormPair({ children }) {
  return <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>{children}</div>;
}

/** A labelled form control; `optional` adds the muted "(optional)" hint. */
export function FormField({ label, optional = false, children }) {
  return (
    <div className="form-group" style={{ margin: 0 }}>
      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
        {label}{optional && <> <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>(optional)</span></>}
      </label>
      {children}
    </div>
  );
}

/** Muted helper text under a form control. */
export function Hint({ children }) {
  return <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>{children}</span>;
}
