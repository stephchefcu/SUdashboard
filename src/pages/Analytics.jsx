import { useMemo } from 'react';
import { Navigate } from 'react-router-dom';
import {
  LuKanban, LuClock, LuCalendarDays, LuUsers, LuWallet, LuStar, LuFileText,
} from 'react-icons/lu';
import { useData } from '../context/DataContext';

const ACCENT = 'var(--accent-start)';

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
  const { projects = [], meetings = [], events = [], members = [], departments = [], currentUser } = useData();

  const data = useMemo(() => {
    const P = Array.isArray(projects) ? projects.filter(Boolean) : [];
    const M = Array.isArray(meetings) ? meetings.filter(Boolean) : [];
    const E = Array.isArray(events) ? events.filter(Boolean) : [];
    const Me = Array.isArray(members) ? members.filter(Boolean) : [];

    const statusOf = (x) => (x.status || '').toLowerCase();
    const completedProjects = P.filter((p) => ['done', 'archived'].includes(statusOf(p)));
    const completedMeetings = M.filter((m) => statusOf(m) === 'completed');

    const projReports = P.filter((p) => p.report).map((p) => ({ ...p.report, title: p.title, type: 'Project' }));
    const meetReports = M.filter((m) => m.report).map((m) => ({ ...m.report, title: m.title, type: 'Meeting' }));
    const allReports = [...projReports, ...meetReports].sort((a, b) => new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0));

    const sats = allReports.map((r) => Number(r.satisfaction) || 0).filter((n) => n > 0);
    const avgSat = sats.length ? (sats.reduce((a, b) => a + b, 0) / sats.length) : 0;
    const totalBudget = allReports.reduce((a, r) => a + (Number(r.budget) || 0), 0);
    const projBudget = projReports.reduce((a, r) => a + (Number(r.budget) || 0), 0);
    const meetBudget = meetReports.reduce((a, r) => a + (Number(r.budget) || 0), 0);
    const reportedAttendees = meetReports.reduce((a, r) => a + (Number(r.attendeesCount) || 0), 0);
    const avgAttendees = meetReports.length ? Math.round(reportedAttendees / meetReports.length) : 0;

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
      projReports, meetReports, allReports,
      avgSat, totalBudget, projBudget, meetBudget, reportedAttendees, avgAttendees,
      reportRateProjects: pct(completedProjects.filter((p) => p.report).length, completedProjects.length),
      reportRateMeetings: pct(completedMeetings.filter((m) => m.report).length, completedMeetings.length),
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
      <div className="page-header" style={{ marginBottom: 'var(--space-lg)' }}>
        <h1>Analytics</h1>
        <p>Team performance, budgets, and satisfaction across projects, meetings, and events.</p>
      </div>

      {/* KPI cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '16px', marginBottom: '20px' }}>
        <StatCard icon={<LuKanban size={17} />} label="Projects" value={data.counts.projects} sub={`${data.completedProjects} completed`} />
        <StatCard icon={<LuClock size={17} />} label="Meetings" value={data.counts.meetings} sub={`${data.completedMeetings} completed`} />
        <StatCard icon={<LuCalendarDays size={17} />} label="Events" value={data.counts.events} />
        <StatCard icon={<LuUsers size={17} />} label="Members" value={data.counts.members} />
        <StatCard icon={<LuStar size={17} />} label="Avg satisfaction" value={`${data.avgSat.toFixed(1)}/10`} sub={`${data.allReports.length} report(s)`} />
        <StatCard icon={<LuWallet size={17} />} label="Total budget spent" value={fmtUZS(data.totalBudget)} sub={`Projects ${fmtUZS(data.projBudget)} · Meetings ${fmtUZS(data.meetBudget)}`} />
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
          <BarRow label="Meetings reported" value={data.reportRateMeetings} max={100} suffix="%" color="#2563eb" />
          <div style={{ marginTop: '10px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Reported meeting attendance: <strong style={{ color: 'var(--text-primary)' }}>{data.reportedAttendees}</strong> total · avg <strong style={{ color: 'var(--text-primary)' }}>{data.avgAttendees}</strong>/meeting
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
                    <td style={{ padding: '10px 8px', color: 'var(--text-secondary)' }}>{r.type === 'Meeting' ? (r.attendeesCount ?? '—') : '—'}</td>
                    <td style={{ padding: '10px 8px', color: 'var(--text-muted)', maxWidth: '260px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.opinion || ''}>{r.opinion || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

function Empty({ text = 'No data yet.' }) {
  return <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)', padding: '8px 0' }}>{text}</p>;
}
