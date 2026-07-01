export default function StatCard({ icon, label, value = 0, suffix = '', loading = false }) {
  return (
    <div className="stat-card" style={{ padding: '20px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '8px', boxShadow: 'none' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#64748b', fontSize: '0.8rem', fontWeight: 500 }}>
        <span>{label}</span>
        {icon && <span style={{ fontSize: '1.05rem', color: '#94a3b8', display: 'flex' }}>{icon}</span>}
      </div>
      <div style={{ fontSize: '2rem', fontWeight: 600, color: '#0f172a', letterSpacing: '-0.03em', lineHeight: 1 }}>
        {loading ? '—' : `${typeof value === 'number' ? value.toLocaleString() : value}${suffix}`}
      </div>
    </div>
  );
}
