export default function StatCard({ icon, label, value = 0, suffix = '', loading = false }) {
  return (
    <div className="stat-card" style={{ padding: '20px', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', display: 'flex', flexDirection: 'column', gap: '8px', boxShadow: 'none' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 500 }}>
        <span>{label}</span>
        {icon && <span style={{ fontSize: '1.05rem', color: 'var(--text-muted)', display: 'flex' }}>{icon}</span>}
      </div>
      <div style={{ fontSize: '2rem', fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '-0.03em', lineHeight: 1 }}>
        {loading ? '—' : `${typeof value === 'number' ? value.toLocaleString() : value}${suffix}`}
      </div>
    </div>
  );
}
