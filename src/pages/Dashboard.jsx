import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LuArrowRight,
  LuHistory,
  LuSparkles
} from 'react-icons/lu';
import { useData } from '../context/DataContext';

export default function Dashboard() {
  const { members = [], projects = [], events = [], announcements = [], departments = [], currentUser, applications = [], suggestions = [] } = useData();
  const navigate = useNavigate();

  const upcomingEventsSlice = useMemo(() => {
    const safeEvents = Array.isArray(events) ? events : [];
    return [...safeEvents]
      .filter((e) => e && e.date && !isNaN(new Date(e.date)) && new Date(e.date) >= new Date())
      .sort((a, b) => new Date(a.date) - new Date(b.date))
      .slice(0, 5);
  }, [events]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
    });
  };

  // 2. Department staffing counts
  const deptStaffing = useMemo(() => {
    const counts = {};
    const safeDepts = Array.isArray(departments) ? departments : [];
    const safeMembers = Array.isArray(members) ? members : [];

    safeDepts.forEach((d) => {
      counts[d.name] = 0;
    });
    safeMembers.forEach((m) => {
      if (m && m.department) {
        counts[m.department] = (counts[m.department] || 0) + 1;
      }
    });

    const data = Object.entries(counts).map(([name, count]) => ({ name, count }));
    const maxCount = Math.max(...data.map(d => d.count), 1);
    return { data, maxCount };
  }, [departments, members]);

  // 3. Dynamic Activity Log
  const recentActivities = useMemo(() => {
    const list = [];
    const safeMembers = Array.isArray(members) ? members : [];
    const safeProjects = Array.isArray(projects) ? projects : [];
    const safeAnnouncements = Array.isArray(announcements) ? announcements : [];
    const safeEvents = Array.isArray(events) ? events : [];
    
    // Member additions
    safeMembers.forEach((m) => {
      if (m && m.joinDate) {
        list.push({
          type: 'member',
          title: `New member joined`,
          description: `${m.name} was added as ${m.role} in ${m.department || 'General'}.`,
          date: m.joinDate
        });
      }
    });

    // Project creation
    safeProjects.forEach((p) => {
      if (p && p.createdAt) {
        list.push({
          type: 'project',
          title: `Project initiated`,
          description: `"${p.title}" was launched under status "${p.status}".`,
          date: p.createdAt
        });
      }
    });

    // Announcements
    safeAnnouncements.forEach((a) => {
      if (a && a.date) {
        const authorObj = a.author ? safeMembers.find(m => m.id === a.author) : null;
        list.push({
          type: 'announcement',
          title: `Notice published`,
          description: `"${a.title}" posted by ${authorObj ? authorObj.name : 'Student Union Team'}.`,
          date: a.date
        });
      }
    });

    // Events
    safeEvents.forEach((e) => {
      if (e && e.date) {
        list.push({
          type: 'event',
          title: `Event scheduled`,
          description: `"${e.title}" set for ${formatDate(e.date)} at ${e.location || 'campus'}.`,
          date: e.date
        });
      }
    });

    return list
      .filter((item) => item.date && !isNaN(new Date(item.date).getTime()))
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 5);
  }, [members, projects, announcements, events]);

  return (
    <div>
      <div className="welcome-hero">
        <h1>
          {getGreeting()}{currentUser?.name ? `, ${currentUser.name}` : ''}!
        </h1>
        <p>
          {new Date().toLocaleDateString('en-GB', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}{' '}
          — Here's your overview for today.
        </p>
      </div>


      {/* Admin-Only Metrics & Staffing Allocation Row */}
      {currentUser?.isAdmin && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-lg)', marginBottom: 'var(--space-lg)' }}>
          {/* Admin Quick Stats */}
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '24px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '16px' }}>
            <h3 style={{ fontSize: '0.98rem', fontWeight: 650, display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-primary)', margin: 0 }}>
              <LuSparkles style={{ color: 'var(--accent-start)' }} />
              Admin Action Required
            </h3>
            <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
              <div onClick={() => navigate('/app/applications')} style={{ flex: 1, background: 'rgba(156, 27, 47, 0.05)', border: '1px solid rgba(156, 27, 47, 0.15)', borderRadius: '10px', padding: '16px', cursor: 'pointer', transition: 'all 0.2s' }}>
                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--accent-start)' }}>
                  {applications.filter(a => a.status === 'pending').length}
                </div>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Pending Applications</div>
              </div>
              <div onClick={() => navigate('/app/suggestions')} style={{ flex: 1, background: 'rgba(59, 130, 246, 0.05)', border: '1px solid rgba(59, 130, 246, 0.15)', borderRadius: '10px', padding: '16px', cursor: 'pointer', transition: 'all 0.2s' }}>
                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#3b82f6' }}>
                  {suggestions.length}
                </div>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Total Suggestions</div>
              </div>
            </div>
          </div>

          {/* Staffing Allocation Progress Bars */}
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '24px', display: 'flex', flexDirection: 'column' }}>
            <h3 style={{ fontSize: '0.98rem', fontWeight: 650, display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-primary)', margin: '0 0 16px' }}>
              <LuSparkles style={{ color: 'var(--accent-start)' }} />
              Staff Distribution by Department
            </h3>
            {deptStaffing.data.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', flexGrow: 1, justifyContent: 'center' }}>
                {deptStaffing.data.slice(0, 4).map((dept) => {
                  const widthPercent = (dept.count / deptStaffing.maxCount) * 100;
                  return (
                    <div key={dept.name} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
                        <span>{dept.name}</span>
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{dept.count} members</span>
                      </div>
                      <div style={{ height: '6px', background: 'var(--bg-tertiary)', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{
                          height: '100%',
                          width: `${widthPercent}%`,
                          background: 'var(--gradient-primary)',
                          borderRadius: '3px',
                          transition: 'width 0.8s ease'
                        }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ flexGrow: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '36px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                No departments configured yet.
              </div>
            )}
          </div>
        </div>
      )}

      <div className="dashboard-widgets">
        {/* Recent Activities Panel */}
        <div className="widget" style={{ margin: 0 }}>
          <div className="widget-header">
            <div className="widget-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <LuHistory style={{ color: 'var(--accent-start)' }} /> Recent Portal Activities
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '8px' }}>
            {recentActivities.map((act, i) => (
              <div key={i} style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                <div style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: 'var(--accent-start)',
                  marginTop: '6px',
                  flexShrink: 0
                }} />
                <div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>{act.title}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px', lineHeight: 1.4 }}>{act.description}</div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '4px' }}>{formatDate(act.date)}</div>
                </div>
              </div>
            ))}
            {recentActivities.length === 0 && (
              <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>No recent activities logged.</div>
            )}
          </div>
        </div>

        {/* Upcoming Events */}
        <div className="widget" style={{ margin: 0 }}>
          <div className="widget-header">
            <div className="widget-title">Upcoming Events</div>
            <button className="widget-link" onClick={() => navigate('/app/events')}>
              View All <LuArrowRight style={{ verticalAlign: 'middle' }} />
            </button>
          </div>
          {upcomingEventsSlice.map((event) => (
            <div className="widget-item" key={event.id} style={{ padding: '12px 0', borderBottom: '1px solid #f1f5f9', flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
              <div className="widget-item-title" style={{ fontSize: '0.9rem', fontWeight: 500, color: '#0f172a' }}>{event.title}</div>
              <div className="widget-item-sub" style={{ fontSize: '0.8rem', color: '#64748b', display: 'flex', gap: '12px' }}>
                <span>{formatDate(event.date)} · {event.time}</span>
                <span>{event.location}</span>
              </div>
            </div>
          ))}
          {upcomingEventsSlice.length === 0 && (
            <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>No upcoming events scheduled.</div>
          )}
        </div>
      </div>
    </div>
  );
}
