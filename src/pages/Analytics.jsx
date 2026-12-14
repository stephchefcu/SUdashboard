import { useMemo, useState, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { LuShieldCheck, LuBuilding2, LuHistory } from 'react-icons/lu';
import { useSession, usePeople, useWork, useActions, useHistory } from '../context/DataContext';
import PageHeader from '../components/PageHeader';
import MemberActivityPanel from '../components/MemberActivityPanel';
import WebsiteUsagePanel from '../components/WebsiteUsagePanel';
import EngagementPanel from '../components/EngagementPanel';
import ProjectGoalsPanel from '../components/ProjectGoalsPanel';
import { departmentStaffing, recentActivity } from '../utils/teamStats';

// Analytics is about how the dashboard itself is used: website usage (time,
// pages, devices, departments), who's drifting away (Member activity, with a
// nudge), members per department, what happened recently (both moved here from
// the Overview), and the admin audit trail. The completion-report panels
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

function Panel({ title, icon: Icon, children, right }) {
  return (
    <div className="ui-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <h3 className="ui-section-title" style={{ margin: 0 }}>{Icon && <Icon aria-hidden="true" />} {title}</h3>
        {right}
      </div>
      {children}
    </div>
  );
}

export default function Analytics() {
  const { currentUser } = useSession();
  const { members = [], applications = [], departments = [] } = usePeople();
  const { projects = [], events = [] } = useWork();
  // Analytics looks back further than the recent window.
  useHistory();
  const { subscribeAuditLog } = useActions();
  const staffing = useMemo(() => departmentStaffing(departments, members), [departments, members]);
  const maxStaff = Math.max(1, ...staffing.map((d) => d.count));
  const activity = useMemo(() => recentActivity({ members, projects, events }), [members, projects, events]);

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

      {/* The team at a glance */}
      <div style={{ marginTop: '20px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '20px' }}>
        <Panel title="Members by department" icon={LuBuilding2}>
          {staffing.length === 0 ? <Empty text="No departments yet." /> : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {staffing.map((d) => (
                <div key={d.name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    <span>{d.name}</span>
                    <span style={{ fontWeight: 650, color: 'var(--text-primary)' }}>{d.count}</span>
                  </div>
                  <div style={{ height: '6px', background: 'var(--bg-tertiary)', borderRadius: 'var(--radius-xs)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${(d.count / maxStaff) * 100}%`, background: 'var(--gradient-primary)', borderRadius: 'var(--radius-xs)' }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="Recent activity" icon={LuHistory}>
          {activity.length === 0 ? <Empty text="Nothing yet." /> : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {activity.map((a, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '8px 0', borderBottom: '1px solid var(--border-subtle)' }}>
                  <div style={{ minWidth: 0 }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>{a.title}</span>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}> — {a.description}</span>
                  </div>
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {new Date(a.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {/* Who comes to meetings and events */}
      <div style={{ marginTop: '20px' }}>
        <EngagementPanel />
      </div>

      {/* SMART goals: targets hit, results missing, term aims */}
      <div style={{ marginTop: '20px' }}>
        <ProjectGoalsPanel />
      </div>

      {/* Who uses the dashboard, and a way to bring people back */}
      <div style={{ marginTop: '20px' }}>
        <MemberActivityPanel />
      </div>

      {/* Recent admin activity (audit trail) */}
      <div style={{ marginTop: '20px' }}>
        <Panel title="Recent admin activity" icon={LuShieldCheck} right={<span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}><LuShieldCheck size={14} /> {audit.length} recent</span>}>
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
