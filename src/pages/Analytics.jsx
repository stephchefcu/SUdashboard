import { useMemo, useState, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { LuShieldCheck } from 'react-icons/lu';
import { useData } from '../context/DataContext';
import PageHeader from '../components/PageHeader';
import MemberActivityPanel from '../components/MemberActivityPanel';
import WebsiteUsagePanel from '../components/WebsiteUsagePanel';

// Analytics is about how the dashboard itself is used: website usage (time,
// pages, devices, departments), who's drifting away (Member activity, with a
// nudge), and the admin audit trail. The completion-report panels
// (satisfaction / budget) were removed — the reports are optional and were
// almost never filed, so they only ever showed empty numbers.

// Human labels for audit-log action codes written by the Cloud Functions.
const AUDIT_LABELS = {
  member_approved: 'Approved member',
  application_rejected: 'Rejected application',
  member_promoted_to_admin: 'Promoted to admin',
  member_email_changed: 'Changed member email',
  member_archived: 'Archived member',
  member_restored: 'Restored member',
  member_deleted: 'Deleted member',
  telegram_link_generated: 'Generated Telegram link',
  orphaned_account_detected: 'Orphaned account detected',
};

// Fallback for codes added to the Functions before this map: "member_foo_bar"
// reads "Member foo bar" rather than a raw snake_case code.
const auditLabel = (action) => AUDIT_LABELS[action]
  || String(action || 'Unknown action').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

function Panel({ title, children, right }) {
  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '14px', padding: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>{title}</h3>
        {right}
      </div>
      {children}
    </div>
  );
}

export default function Analytics() {
  const { members = [], applications = [], currentUser, subscribeAuditLog } = useData();

  const [audit, setAudit] = useState([]);

  // Promotions and rejections are logged with a uid but no name; resolve it from
  // the live members / applications so the feed reads "— Jane Doe", not nothing.
  const nameByUid = useMemo(() => {
    const map = new Map();
    (Array.isArray(applications) ? applications : []).forEach((a) => a?.id && a.name && map.set(a.id, a.name));
    (Array.isArray(members) ? members : []).forEach((m) => m?.id && m.name && map.set(m.id, m.name));
    return map;
  }, [applications, members]);
  const targetName = (e) => e.targetName || (e.targetUid && nameByUid.get(e.targetUid)) || '';

  useEffect(() => {
    if (!currentUser?.isAdmin || !subscribeAuditLog) return;
    const unsub = subscribeAuditLog(setAudit, 40);
    return () => unsub && unsub();
  }, [currentUser?.isAdmin, subscribeAuditLog]);

  if (!currentUser?.isAdmin) {
    return <Navigate to="/app" replace />;
  }

  return (
    <div style={{ animation: 'fadeIn 0.3s ease' }}>
      <PageHeader title="Analytics" subtitle="How the team uses the dashboard: time spent, pages, devices and departments." />

      <WebsiteUsagePanel />

      {/* Who uses the dashboard, and a way to bring people back */}
      <div style={{ marginTop: '20px' }}>
        <MemberActivityPanel />
      </div>

      {/* Recent admin activity (audit trail) */}
      <div style={{ marginTop: '20px' }}>
        <Panel title="Recent admin activity" right={<span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}><LuShieldCheck size={14} /> {audit.length} recent</span>}>
          {audit.length === 0 ? (
            <Empty text="No recorded admin actions yet. Approvals, rejections, promotions, archives, deletions and email changes appear here." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {audit.map((e) => {
                const when = e.at?.toDate?.();
                return (
                  <div key={e.id} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px', padding: '9px 0', borderBottom: '1px solid var(--border-subtle)' }}>
                    <div style={{ minWidth: 0 }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>{auditLabel(e.action)}</span>
                      {targetName(e) && <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}> — {targetName(e)}</span>}
                      {e.details && <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}> ({e.details})</span>}
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>by {e.actorEmail || e.actorUid || (e.action === 'orphaned_account_detected' ? 'system check' : 'unknown')}</div>
                    </div>
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                      {when ? when.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Empty({ text = 'No data yet.' }) {
  return <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)', padding: '8px 0' }}>{text}</p>;
}
