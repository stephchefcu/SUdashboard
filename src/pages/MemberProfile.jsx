import { useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  LuChevronRight,
  LuMail,
  LuPhone,
  LuCalendar,
  LuGraduationCap,
  LuBookOpen,
  LuUser,
  LuBriefcase,
  LuLink,
  LuKanban,
  LuCalendarDays,
  LuMapPin,
} from 'react-icons/lu';
import { useData } from '../context/DataContext';

const getInitials = (name) => {
  if (!name) return '??';
  const clean = name.trim();
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

export default function MemberProfile() {
  const { memberId } = useParams();
  const navigate = useNavigate();
  const { members, projects, events, admins = [] } = useData();

  const isMyProfile = !memberId || memberId === 'profile';
  const currentUserUsername = window.sessionStorage.getItem('su-admin-user') || 'suadmin';
  const currentAdmin = admins.find(a => a && a.username === currentUserUsername) || {
    id: 'admin-suadmin',
    name: 'SU Administrator',
    role: 'Administrator',
    email: 'admin@studentunion.edu',
    phone: '+44 20 7946 0921',
    department: 'Executive',
    year: 'Staff',
    faculty: 'Student Union Board',
    joinDate: '2025-01-01',
    bio: 'Lead Administrator overseeing Student Union operations, team management, and campus initiatives.',
    skills: ['Leadership', 'Event Management', 'Governance', 'Budgeting']
  };

  const member = useMemo(() => {
    if (isMyProfile) return currentAdmin;
    return members.find((m) => m && m.id === memberId) || admins.find((a) => a && (a.id === memberId || a.username === memberId)) || currentAdmin;
  }, [members, admins, memberId, isMyProfile, currentAdmin]);

  const assignedProjects = useMemo(() => {
    if (!member) return [];
    return projects.filter((p) => (p.assignedMembers || []).includes(member.id));
  }, [projects, member]);

  const organizedEvents = useMemo(() => {
    if (!member) return [];
    return events.filter((e) => e.organizer === member.id);
  }, [events, member]);

  const reportsTo = useMemo(() => {
    if (!member || !member.reportsTo) return null;
    return members.find((m) => m.id === member.reportsTo);
  }, [members, member]);

  const directReports = useMemo(() => {
    if (!member) return [];
    return members.filter((m) => m.reportsTo === member.id);
  }, [members, member]);

  if (!member) {
    return (
      <div className="empty-state">
        <h3>Member not found</h3>
        <p>The member you're looking for doesn't exist.</p>
        <button className="btn-primary" onClick={() => navigate('/admin/team')} style={{ marginTop: '16px' }}>
          Back to Team
        </button>
      </div>
    );
  }

  const statusColors = {
    todo: { bg: 'rgba(99,102,241,0.15)', color: 'var(--color-todo)' },
    'in-progress': { bg: 'rgba(59,130,246,0.15)', color: 'var(--color-in-progress)' },
    review: { bg: 'rgba(245,158,11,0.15)', color: 'var(--color-review)' },
    done: { bg: 'rgba(34,197,94,0.15)', color: 'var(--color-done)' },
  };

  const formatDate = (dateStr) =>
    new Date(dateStr).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <div className="profile-page">
      <div className="profile-breadcrumb">
        {isMyProfile ? (
          <span>Account Profile</span>
        ) : (
          <>
            <Link to="/admin/team">Team</Link>
            <LuChevronRight />
            <span>{member.name}</span>
          </>
        )}
      </div>

      {/* Hero Section */}
      <div className="profile-hero">
        <div className="profile-avatar" style={{
          width: '100px',
          height: '100px',
          borderRadius: '50%',
          border: '3px solid var(--accent-start)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#9c1b2f',
          color: '#ffffff',
          fontWeight: 600,
          fontSize: '2rem'
        }}>
          {getInitials(member.name)}
        </div>
        <div className="profile-info">
          <h1>{member.name}</h1>
          <div className="profile-info-role">{member.role}</div>
          <div className="profile-info-meta">
            <span className="profile-meta-item">
              <LuBriefcase /> {member.department}
            </span>
            <span className="profile-meta-item">
              <LuGraduationCap /> {member.year}
            </span>
            <span className="profile-meta-item">
              <LuBookOpen /> {member.faculty}
            </span>
            <span className="profile-meta-item">
              <LuCalendar /> Joined {formatDate(member.joinDate)}
            </span>
          </div>
        </div>
      </div>

      {/* Profile Sections */}
      <div className="profile-sections">
        {/* About */}
        <div className="profile-section">
          <h3 className="profile-section-title">
            <LuUser /> About
          </h3>
          <p>{member.bio}</p>

          {reportsTo && (
            <div style={{ marginTop: '16px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '6px' }}>Reports to</div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                  padding: '6px 0',
                }}
                onClick={() => navigate(`/admin/team/${reportsTo.id}`)}
              >
                <div style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: '#9c1b2f',
                  color: '#ffffff',
                  fontWeight: 600,
                  fontSize: '0.65rem'
                }}>
                  {getInitials(reportsTo.name)}
                </div>
                <div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 500 }}>{reportsTo.name}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{reportsTo.role}</div>
                </div>
              </div>
            </div>
          )}

          {directReports.length > 0 && (
            <div style={{ marginTop: '12px' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '6px' }}>
                Direct Reports ({directReports.length})
              </div>
              {directReports.map((dr) => (
                <div
                  key={dr.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    padding: '4px 0',
                  }}
                  onClick={() => navigate(`/admin/team/${dr.id}`)}
                >
                    <div style={{
                      width: '24px',
                      height: '24px',
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: '#9c1b2f',
                      color: '#ffffff',
                      fontWeight: 600,
                      fontSize: '0.6rem'
                    }}>
                      {getInitials(dr.name)}
                    </div>
                  <span style={{ fontSize: '0.82rem' }}>{dr.name}</span>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>· {dr.role}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Contact & General Info */}
        <div className="profile-section">
          <h3 className="profile-section-title">
            <LuMail /> Contact & General
          </h3>
          <div className="profile-detail-row">
            <LuMail /> {member.email}
          </div>
          {member.phone && (
            <div className="profile-detail-row">
              <LuPhone /> {member.phone}
            </div>
          )}
          {member.birthDate && (
            <div className="profile-detail-row">
              <strong>Birth Date:</strong> {member.birthDate}
            </div>
          )}
          {member.telegram && (
            <div className="profile-detail-row">
              <strong>Telegram:</strong> {member.telegram.startsWith('@') ? member.telegram : `@${member.telegram}`}
            </div>
          )}
          {member.username && (
            <div className="profile-detail-row">
              <strong>Username:</strong> {member.username}
            </div>
          )}
          {member.socialLinks?.linkedin && (
            <div className="profile-detail-row">
              <LuLink />{' '}
              <a href={member.socialLinks.linkedin} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-accent)' }}>
                LinkedIn Profile
              </a>
            </div>
          )}
          {member.socialLinks?.instagram && (
            <div className="profile-detail-row">
              <LuLink />{' '}
              <a href={member.socialLinks.instagram} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-accent)' }}>
                Instagram Profile
              </a>
            </div>
          )}

          <div style={{ marginTop: '16px' }}>
            <a href={`mailto:${member.email}`}>
              <button className="btn-primary" style={{ width: '100%', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                <LuMail /> Send Email
              </button>
            </a>
          </div>
        </div>

        {/* Location & Academic Info */}
        {(member.city || member.branch || member.currentSchool || member.dreamUniversity || member.major || member.interests) && (
          <div className="profile-section">
            <h3 className="profile-section-title">
              <LuGraduationCap /> Background & Location
            </h3>
            {member.city && (
              <div className="profile-detail-row">
                <strong>City:</strong> {member.city}
              </div>
            )}
            {member.branch && (
              <div className="profile-detail-row">
                <strong>Branch:</strong> {member.branch}
              </div>
            )}
            {member.currentSchool && (
              <div className="profile-detail-row">
                <strong>Current School:</strong> {member.currentSchool}
              </div>
            )}
            {member.dreamUniversity && (
              <div className="profile-detail-row">
                <strong>Dream University:</strong> {member.dreamUniversity}
              </div>
            )}
            {member.major && (
              <div className="profile-detail-row">
                <strong>Major:</strong> {member.major}
              </div>
            )}
            {member.interests && (
              <div className="profile-detail-row" style={{ display: 'block' }}>
                <strong style={{ display: 'block', marginBottom: '6px' }}>Interests:</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {member.interests.split(',').map((s) => s.trim()).filter(Boolean).map((interest, idx) => (
                    <span key={idx} className="skill-tag" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem' }}>
                      {interest}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Skills */}
        <div className="profile-section">
          <h3 className="profile-section-title">
            <LuBriefcase /> Skills & Expertise
          </h3>
          <div className="profile-skills">
            {(member.skills || ['Management', 'Administration']).map((skill) => (
              <span key={skill} className="skill-tag">
                {skill}
              </span>
            ))}
          </div>

          <div style={{ marginTop: '20px' }}>
            <h3 className="profile-section-title" style={{ fontSize: '0.88rem' }}>
              <LuKanban /> Activity Summary
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '8px' }}>
              <div style={{
                background: 'var(--gradient-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: '12px',
                textAlign: 'center'
              }}>
                <div style={{ fontSize: '1.4rem', fontWeight: 700, fontFamily: 'var(--font-heading)' }}>
                  {assignedProjects.length}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Projects
                </div>
              </div>
              <div style={{
                background: 'var(--gradient-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: '12px',
                textAlign: 'center'
              }}>
                <div style={{ fontSize: '1.4rem', fontWeight: 700, fontFamily: 'var(--font-heading)' }}>
                  {organizedEvents.length}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Events
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Projects & Events */}
        <div className="profile-section">
          <h3 className="profile-section-title">
            <LuKanban /> Assigned Projects
          </h3>
          {assignedProjects.length > 0 ? (
            assignedProjects.map((p) => (
              <div key={p.id} className="profile-project-item">
                <div>
                  <div className="profile-project-name">{p.title}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    Due {formatDate(p.dueDate)} · {p.progress}%
                  </div>
                </div>
                <span
                  className="profile-project-status"
                  style={{
                    background: statusColors[p.status]?.bg,
                    color: statusColors[p.status]?.color,
                  }}
                >
                  {p.status.replace('-', ' ')}
                </span>
              </div>
            ))
          ) : (
            <p style={{ fontSize: '0.82rem' }}>No projects assigned yet.</p>
          )}

          {organizedEvents.length > 0 && (
            <>
              <h3 className="profile-section-title" style={{ marginTop: '20px', fontSize: '0.88rem' }}>
                <LuCalendarDays /> Events Organized
              </h3>
              {organizedEvents.map((e) => (
                <div key={e.id} className="profile-project-item">
                  <div>
                    <div className="profile-project-name">{e.title}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <LuCalendar style={{ fontSize: '0.65rem' }} /> {formatDate(e.date)}
                      <LuMapPin style={{ fontSize: '0.65rem' }} /> {e.location}
                    </div>
                  </div>
                  <span
                    className="profile-project-status"
                    style={{
                      background: 'rgba(99,102,241,0.15)',
                      color: 'var(--cat-general)',
                    }}
                  >
                    {e.category}
                  </span>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
