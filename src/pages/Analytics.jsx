import { useMemo, useState, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import {
  LuKanban, LuClock, LuCalendarDays, LuUsers, LuWallet, LuStar, LuFileText, LuShieldCheck,
} from 'react-icons/lu';
import { useData } from '../context/DataContext';
import PageHeader from '../components/PageHeader';
import MemberActivityPanel from '../components/MemberActivityPanel';

const ACCENT = 'var(--accent-start)';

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

const fmtUZS = (n) => `${(Number(n) || 0).toLocaleString('en-US').replace(/,/g, ' ')} so'm`;
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);

function StatCard({ icon, label, value, sub }) {
  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '14px', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>{label}</span>
        <span style={{ width: '32px', height: '32px', borderRadius: '9px', background: 'rgba(156,27,47,0.08)', color: ACCENT, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{icon}</span>
      </div>
      <span style={{ fontSize: '1.7rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1 }}>{value}</span>
      {sub && <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{sub}</span>}
    </div>
  );
}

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

function BarRow({ label, value, max, color = ACCENT, suffix }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
      <span style={{ width: '120px', fontSize: '0.8rem', color: 'var(--text-secondary)', flexShrink: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
      <div style={{ flex: 1, height: '10px', background: 'var(--bg-tertiary)', borderRadius: '6px', overflow: 'hidden' }}>
        <div style={{ width: `${max > 0 ? Math.max(2, (value / max) * 100) : 0}%`, height: '100%', background: color, borderRadius: '6px', transition: 'width 0.4s ease' }} />
      </div>
      <span style={{ width: '64px', textAlign: 'right', fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', flexShrink: 0 }}>{suffix ? `${value}${suffix}` : value}</span>
    </div>
  );
}

export default function Analytics() {
  const { projects = [], meetings = [], events = [], members = [], departments = [], applications = [], currentUser, subscribeAuditLog } = useData();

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

  const data = useMemo(() => {
    const P = Array.isArray(projects) ? projects.filter(Boolean) : [];
    const M = Array.isArray(meetings) ? meetings.filter(Boolean) : [];
    const E = Array.isArray(events) ? events.filter(Boolean) : [];
    // Former (archived) members are excluded from headcount analytics.
    const Me = Array.isArray(members) ? members.filter((m) => m && (m.status || '') !== 'archived') : [];

    const statusOf = (x) => (x.status || '').toLowerCase();
    const completedProjects = P.filter((p) => ['done', 'archived'].includes(statusOf(p)));
    const completedMeetings = M.filter((m) => statusOf(m) === 'completed');
    const completedEvents = E.filter((e) => statusOf(e) === 'archived');

    const projReports = P.filter((p) => p.report).map((p) => ({ ...p.report, title: p.title, type: 'Project' }));
    const meetReports = M.filter((m) => m.report).map((m) => ({ ...m.report, title: m.title, type: 'Meeting' }));
    const eventReports = E.filter((e) => e.report).map((e) => ({ ...e.report, title: e.title, type: 'Event' }));
    const allReports = [...projReports, ...meetReports, ...eventReports].sort((a, b) => new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0));

    const sats = allReports.map((r) => Number(r.satisfaction) || 0).filter((n) => n > 0);
    const avgSat = sats.length ? (sats.reduce((a, b) => a + b, 0) / sats.length) : 0;
    const totalBudget = allReports.reduce((a, r) => a + (Number(r.budget) || 0), 0);
    const projBudget = projReports.reduce((a, r) => a + (Number(r.budget) || 0), 0);
    const meetBudget = meetReports.reduce((a, r) => a + (Number(r.budget) || 0), 0);
    const eventBudget = eventReports.reduce((a, r) => a + (Number(r.budget) || 0), 0);
    // Both events and meetings record an attendee count in their report.
    const attendeeReports = [...meetReports, ...eventReports];
    const reportedAttendees = attendeeReports.reduce((a, r) => a + (Number(r.attendeesCount) || 0), 0);
    const avgAttendees = attendeeReports.length ? Math.round(reportedAttendees / attendeeReports.length) : 0;

    const projectsByStatus = ['proposed', 'todo', 'in-progress', 'done', 'archived', 'denied'].map((s) => ({
      label: s === 'in-progress' ? 'In Progress' : s.charAt(0).toUpperCase() + s.slice(1),
      value: P.filter((p) => statusOf(p) === s).length,
    })).filter((r) => r.value > 0);

    const deptNames = (Array.isArray(departments) ? departments : []).map((d) => d?.name).filter(Boolean);
    const membersByDept = (deptNames.length ? deptNames : Array.from(new Set(Me.map((m) => m.department).filter(Boolean))))
      .map((name) => ({ label: name, value: Me.filter((m) => m.department === name).length }))
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value);

    const eventCats = Array.from(new Set(E.map((e) => e.category || 'General')));
    const eventsByCategory = eventCats.map((c) => ({ label: c, value: E.filter((e) => (e.category || 'General') === c).length }))
      .filter((r) => r.value > 0).sort((a, b) => b.value - a.value);

    return {
      counts: { projects: P.length, meetings: M.length, events: E.length, members: Me.length },
      completedProjects: completedProjects.length,
      completedMeetings: completedMeetings.length,
      completedEvents: completedEvents.length,
      projReports, meetReports, eventReports, allReports,
      avgSat, totalBudget, projBudget, meetBudget, eventBudget, reportedAttendees, avgAttendees,
      reportRateProjects: pct(completedProjects.filter((p) => p.report).length, completedProjects.length),
      reportRateMeetings: pct(completedMeetings.filter((m) => m.report).length, completedMeetings.length),
      reportRateEvents: pct(completedEvents.filter((e) => e.report).length, completedEvents.length),
      projectsByStatus, membersByDept, eventsByCategory,
    };
  }, [projects, meetings, events, members, departments]);

  if (!currentUser?.isAdmin) {
    return <Navigate to="/app" replace />;
  }

  const maxStatus = Math.max(1, ...data.projectsByStatus.map((r) => r.value));
  const maxDept = Math.max(1, ...data.membersByDept.map((r) => r.value));
  const maxCat = Math.max(1, ...data.eventsByCategory.map((r) => r.value));

  return (
    <div style={{ animation: 'fadeIn 0.3s ease' }}>
      <PageHeader title="Analytics" subtitle="Team performance, budgets, and satisfaction across projects, meetings, and events." />

      {/* KPI cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '16px', marginBottom: '20px' }}>
        <StatCard icon={<LuKanban size={17} />} label="Projects" value={data.counts.projects} sub={`${data.completedProjects} completed`} />
        <StatCard icon={<LuClock size={17} />} label="Meetings" value={data.counts.meetings} sub={`${data.completedMeetings} completed`} />
        <StatCard icon={<LuCalendarDays size={17} />} label="Events" value={data.counts.events} />
        <StatCard icon={<LuUsers size={17} />} label="Members" value={data.counts.members} />
        <StatCard icon={<LuStar size={17} />} label="Avg satisfaction" value={`${data.avgSat.toFixed(1)}/10`} sub={`${data.allReports.length} report(s)`} />
        <StatCard icon={<LuWallet size={17} />} label="Total budget spent" value={fmtUZS(data.totalBudget)} sub={`Projects ${fmtUZS(data.projBudget)} · Events ${fmtUZS(data.eventBudget)} · Meetings ${fmtUZS(data.meetBudget)}`} />
      </div>

      {/* Satisfaction gauge + report coverage */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px', marginBottom: '20px' }}>
        <Panel title="Overall satisfaction">
          <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
            <div style={{ fontSize: '2.6rem', fontWeight: 800, color: ACCENT, lineHeight: 1 }}>{data.avgSat.toFixed(1)}<span style={{ fontSize: '1rem', color: 'var(--text-muted)', fontWeight: 700 }}>/10</span></div>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', gap: '4px' }}>
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <div key={n} style={{ flex: 1, height: '22px', borderRadius: '4px', background: n <= Math.round(data.avgSat) ? ACCENT : 'var(--bg-tertiary)' }} />
                ))}
              </div>
              <div style={{ marginTop: '8px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Across {data.allReports.length} completion report(s)
              </div>
            </div>
          </div>
        </Panel>

        <Panel title="Report coverage">
          <BarRow label="Projects reported" value={data.reportRateProjects} max={100} suffix="%" />
          <BarRow label="Events reported" value={data.reportRateEvents} max={100} suffix="%" color="#0f766e" />
          <BarRow label="Meetings reported" value={data.reportRateMeetings} max={100} suffix="%" color="#2563eb" />
          <div style={{ marginTop: '10px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Reported attendance (events + meetings): <strong style={{ color: 'var(--text-primary)' }}>{data.reportedAttendees}</strong> total · avg <strong style={{ color: 'var(--text-primary)' }}>{data.avgAttendees}</strong>/item
          </div>
        </Panel>
      </div>

      {/* Distributions */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px', marginBottom: '20px' }}>
        <Panel title="Projects by status">
          {data.projectsByStatus.length === 0 ? <Empty /> : data.projectsByStatus.map((r) => (
            <BarRow key={r.label} label={r.label} value={r.value} max={maxStatus} />
          ))}
        </Panel>
        <Panel title="Members by department">
          {data.membersByDept.length === 0 ? <Empty /> : data.membersByDept.map((r) => (
            <BarRow key={r.label} label={r.label} value={r.value} max={maxDept} color="#2563eb" />
          ))}
        </Panel>
        <Panel title="Events by category">
          {data.eventsByCategory.length === 0 ? <Empty /> : data.eventsByCategory.map((r) => (
            <BarRow key={r.label} label={r.label} value={r.value} max={maxCat} color="#0f766e" />
          ))}
        </Panel>
      </div>

      {/* Recent reports table */}
      <Panel title="Recent completion reports" right={<span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}><LuFileText size={14} /> {data.allReports.length} total</span>}>
        {data.allReports.length === 0 ? (
          <Empty text="No completion reports filed yet. They appear here once members finish projects or meetings." />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '640px' }}>
              <thead>
                <tr style={{ textAlign: 'left', fontSize: '0.75rem', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '10px 8px', fontWeight: 600 }}>Item</th>
                  <th style={{ padding: '10px 8px', fontWeight: 600 }}>Type</th>
                  <th style={{ padding: '10px 8px', fontWeight: 600 }}>Satisfaction</th>
                  <th style={{ padding: '10px 8px', fontWeight: 600 }}>Budget</th>
                  <th style={{ padding: '10px 8px', fontWeight: 600 }}>Attendees</th>
                  <th style={{ padding: '10px 8px', fontWeight: 600 }}>Opinion</th>
                </tr>
              </thead>
              <tbody>
                {data.allReports.slice(0, 25).map((r, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: '0.82rem' }}>
                    <td style={{ padding: '10px 8px', fontWeight: 600, color: 'var(--text-primary)' }}>{r.title || '—'}</td>
                    <td style={{ padding: '10px 8px', color: 'var(--text-secondary)' }}>{r.type}</td>
                    <td style={{ padding: '10px 8px', fontWeight: 700, color: ACCENT }}>{r.satisfaction || 0}/10</td>
                    <td style={{ padding: '10px 8px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{fmtUZS(r.budget)}</td>
                    <td style={{ padding: '10px 8px', color: 'var(--text-secondary)' }}>{(r.type === 'Meeting' || r.type === 'Event') ? (r.attendeesCount ?? '—') : '—'}</td>
                    <td style={{ padding: '10px 8px', color: 'var(--text-muted)', maxWidth: '260px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.opinion || ''}>{r.opinion || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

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
