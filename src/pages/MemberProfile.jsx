import { useState, useMemo } from 'react';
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
  LuPencil,
  LuX,
  LuCheck,
  LuGlobe,
  LuMessageSquare,
  LuBuilding,
  LuShare2,
  LuAward,
  LuUsers,
} from 'react-icons/lu';
import { useData } from '../context/DataContext';
import { getInitials, formatDate } from '../utils/helpers';

const DEFAULT_ADMIN_FALLBACK = {
  id: 'member-suadmin',
  name: 'SU Administrator',
  role: 'Executive Admin',
  email: 'admin@studentunion.edu',
  phone: '+44 20 7946 0921',
  department: 'Executive',
  faculty: 'Student Union Board',
  joinDate: '2025-01-01',
  skills: ['Leadership', 'Event Management', 'Governance', 'Budgeting'],
  interests: ['Student Welfare', 'Public Speaking', 'Strategic Planning'],
  bio: 'Leading the Student Union Executive Board to empower student initiatives, oversee campus organizations, and drive impactful community projects.',
  city: 'London',
  branch: 'Main Campus',
  currentSchool: 'King\'s College London',
  dreamUniversity: 'Oxford University',
  major: 'Philosophy, Politics and Economics (PPE)',
  year: 'Year 3',
  level: 'Senior Executive'
};

export default function MemberProfile() {
  const { memberId } = useParams();
  const navigate = useNavigate();
  const { members = [], projects = [], events = [], currentUser, saveMember } = useData();

  const isMyProfile = !memberId || memberId === 'profile' || memberId === 'me' || memberId === currentUser?.id || memberId === currentUser?.uid;
  const currentAdmin = currentUser || DEFAULT_ADMIN_FALLBACK;

  const member = useMemo(() => {
    if (isMyProfile) return currentAdmin;
    return members.find((m) => m && (m.id === memberId || m.username === memberId)) || currentAdmin;
  }, [members, memberId, isMyProfile, currentAdmin]);

  const canEdit = isMyProfile || currentUser?.isAdmin;

  // Edit State
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({});

  const handleOpenEdit = () => {
    setEditForm({
      name: member.name || '',
      role: member.role || '',
      department: member.department || '',
      faculty: member.faculty || '',
      email: member.email || '',
      phone: member.phone || '',
      telegram: member.telegram ? member.telegram.replace('@', '') : '',
      linkedin: member.socialLinks?.linkedin || member.linkedin || '',
      instagram: member.socialLinks?.instagram || member.instagram || '',
      birthDate: member.birthDate || '',
      city: member.city || '',
      branch: member.branch || '',
      currentSchool: member.currentSchool || '',
      dreamUniversity: member.dreamUniversity || '',
      major: member.major || '',
      year: member.year || '',
      level: member.level || '',
      bio: member.bio || '',
      skills: Array.isArray(member.skills) ? member.skills.join(', ') : (member.skills || ''),
      interests: Array.isArray(member.interests) ? member.interests.join(', ') : (member.interests || ''),
      avatar: member.avatar || ''
    });
    setIsEditing(true);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const skillsArray = editForm.skills
      ? editForm.skills.split(',').map(s => s.trim()).filter(Boolean)
      : ['Management'];
    const interestsArray = editForm.interests
      ? editForm.interests.split(',').map(s => s.trim()).filter(Boolean)
      : [];

    const updatedMember = {
      ...member,
      ...editForm,
      id: member.id || 'member-suadmin',
      skills: skillsArray,
      interests: interestsArray,
      socialLinks: {
        linkedin: editForm.linkedin || '',
        instagram: editForm.instagram || ''
      }
    };

    if (saveMember) {
      await saveMember(updatedMember);
    }
    setIsEditing(false);
  };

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
      <div className="empty-state" style={{ padding: '4rem 1rem', textAlign: 'center' }}>
        <h3>Member not found</h3>
        <p style={{ color: 'var(--text-secondary)' }}>The member profile you are looking for does not exist or was removed.</p>
        <button className="btn-primary" onClick={() => navigate('/app/team')} style={{ marginTop: '16px' }}>
          Back to Team Directory
        </button>
      </div>
    );
  }

  const statusColors = {
    todo: { bg: 'rgba(99,102,241,0.15)', color: 'var(--color-todo)' },
    'in-progress': { bg: 'rgba(59,130,246,0.15)', color: 'var(--color-in-progress)' },
    done: { bg: 'rgba(34,197,94,0.15)', color: 'var(--color-done)' },
  };

  const skillsList = Array.isArray(member.skills) && member.skills.length > 0
    ? member.skills
    : ['Leadership', 'Teamwork', 'Project Management'];

  const interestsList = Array.isArray(member.interests)
    ? member.interests
    : (typeof member.interests === 'string' ? member.interests.split(',').map(s => s.trim()).filter(Boolean) : []);

  return (
    <div className="profile-page" style={{ paddingBottom: '40px' }}>
      {/* Breadcrumb Header */}
      <div className="profile-breadcrumb" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
        <Link to="/app/team" style={{ color: 'var(--text-secondary)', textDecoration: 'none', transition: 'color 0.2s' }} className="hover-accent">
          Team Directory
        </Link>
        <LuChevronRight style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }} />
        <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{member.name}</span>
      </div>

      {/* Hero Banner Section */}
      <div style={{
        position: 'relative',
        borderRadius: '20px',
        overflow: 'hidden',
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-subtle)',
        boxShadow: '0 10px 30px rgba(0,0,0,0.08)',
        marginBottom: '28px'
      }}>
        {/* Decorative Top Gradient Banner */}
        <div style={{
          height: '140px',
          background: 'linear-gradient(135deg, #9c1b2f 0%, #63101e 50%, #1e293b 100%)',
          position: 'relative'
        }}>
          <div style={{ position: 'absolute', top: '16px', right: '20px', display: 'flex', gap: '10px' }}>
            <span style={{
              background: 'rgba(255, 255, 255, 0.2)',
              backdropFilter: 'blur(8px)',
              color: '#ffffff',
              padding: '6px 14px',
              borderRadius: '20px',
              fontSize: '0.75rem',
              fontWeight: 700,
              letterSpacing: '0.5px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}>
              <LuAward /> {member.role || 'Member'}
            </span>
          </div>
        </div>

        {/* Hero Content Box */}
        <div style={{ padding: '0 32px 28px 32px', display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: '20px', marginTop: '-50px', position: 'relative', zIndex: 2 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: '24px' }}>
            {/* Avatar */}
            <div style={{
              width: '120px',
              height: '120px',
              borderRadius: '50%',
              border: '4px solid var(--bg-secondary)',
              boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
              background: '#9c1b2f',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: '2.5rem',
              overflow: 'hidden',
              flexShrink: 0
            }}>
              {member.avatar ? (
                <img src={member.avatar} alt={member.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                getInitials(member.name)
              )}
            </div>

            {/* Basic Info */}
            <div style={{ paddingBottom: '4px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <h1 style={{ fontSize: '2.2rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, letterSpacing: '-0.5px' }}>
                  {member.name}
                </h1>
                {member.year && (
                  <span style={{ fontSize: '0.78rem', padding: '4px 10px', borderRadius: '6px', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', fontWeight: 600, border: '1px solid var(--border-subtle)' }}>
                    {member.year}
                  </span>
                )}
              </div>
              <div style={{ fontSize: '1.1rem', color: 'var(--accent-start)', fontWeight: 600, marginTop: '4px' }}>
                {member.role || 'Student Union Member'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', marginTop: '12px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                {member.department && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <LuBriefcase style={{ color: 'var(--accent-start)' }} /> {member.department} Department
                  </span>
                )}
                {member.faculty && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <LuBookOpen style={{ color: 'var(--accent-start)' }} /> {member.faculty}
                  </span>
                )}
                {member.joinDate && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <LuCalendar style={{ color: 'var(--accent-start)' }} /> Joined {formatDate(member.joinDate)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', paddingBottom: '4px' }}>
            <a href={`mailto:${member.email}`} style={{ textDecoration: 'none' }}>
              <button className="btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', borderRadius: '10px', fontWeight: 600, cursor: 'pointer' }}>
                <LuMail /> Send Email
              </button>
            </a>
            {canEdit && (
              <button
                onClick={handleOpenEdit}
                className="btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 20px', borderRadius: '10px', background: 'var(--accent-start)', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer', boxShadow: '0 4px 12px rgba(156, 27, 47, 0.25)' }}
              >
                <LuPencil /> Edit Profile
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Profile Content Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px', alignItems: 'start' }}>
        
        {/* Left Column (Main Content & Activity) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', gridColumn: 'span 2 / auto', minWidth: '300px' }}>
          
          {/* About & Bio Section */}
          <div className="glass-panel" style={{ padding: '24px', borderRadius: '16px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 16px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <LuUser style={{ color: 'var(--accent-start)' }} /> About & Professional Summary
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', lineHeight: 1.6, margin: '0 0 20px 0', whiteSpace: 'pre-line' }}>
              {member.bio || `${member.name} is a dedicated ${member.role || 'Member'} within the ${member.department || 'General'} Department. Actively participating in Student Union projects, organizing campus initiatives, and fostering collaborative team development.`}
            </p>

            {/* Reporting Structure */}
            {(reportsTo || directReports.length > 0) && (
              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '20px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
                {reportsTo && (
                  <div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
                      Reports To
                    </div>
                    <div
                      onClick={() => navigate(`/app/profile/${reportsTo.id}`)}
                      className="hover-card-bg"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: 'var(--bg-primary)',
                        border: '1px solid var(--border-subtle)',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: '#9c1b2f', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.8rem', flexShrink: 0 }}>
                        {reportsTo.avatar ? <img src={reportsTo.avatar} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : getInitials(reportsTo.name)}
                      </div>
                      <div style={{ overflow: 'hidden' }}>
                        <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{reportsTo.name}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{reportsTo.role}</div>
                      </div>
                    </div>
                  </div>
                )}

                {directReports.length > 0 && (
                  <div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
                      Direct Reports ({directReports.length})
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {directReports.map((dr) => (
                        <div
                          key={dr.id}
                          onClick={() => navigate(`/app/profile/${dr.id}`)}
                          className="hover-card-bg"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '8px 12px',
                            borderRadius: '10px',
                            background: 'var(--bg-primary)',
                            border: '1px solid var(--border-subtle)',
                            cursor: 'pointer',
                            transition: 'all 0.2s ease'
                          }}
                        >
                          <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: '#1e293b', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: '0.7rem', flexShrink: 0 }}>
                            {dr.avatar ? <img src={dr.avatar} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : getInitials(dr.name)}
                          </div>
                          <div style={{ overflow: 'hidden', flex: 1 }}>
                            <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{dr.name}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{dr.role}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Assigned Projects Section */}
          <div className="glass-panel" style={{ padding: '24px', borderRadius: '16px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 16px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <LuKanban style={{ color: 'var(--accent-start)' }} /> Assigned Projects ({assignedProjects.length})
              </span>
            </h3>

            {assignedProjects.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {assignedProjects.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => navigate(`/app/projects/${p.id}`)}
                    className="hover-card-bg"
                    style={{
                      padding: '16px',
                      borderRadius: '12px',
                      background: 'var(--bg-primary)',
                      border: '1px solid var(--border-subtle)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '16px',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {p.title}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        <span>Due: {formatDate(p.dueDate)}</span>
                        <span>·</span>
                        <span>Priority: <strong style={{ textTransform: 'capitalize' }}>{p.priority || 'Medium'}</strong></span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexShrink: 0 }}>
                      {/* Progress Bar */}
                      <div style={{ width: '80px', display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-end' }}>
                        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>{p.progress || 0}%</span>
                        <div style={{ width: '100%', height: '6px', background: 'rgba(0,0,0,0.1)', borderRadius: '3px', overflow: 'hidden' }}>
                          <div style={{ width: `${p.progress || 0}%`, height: '100%', background: 'var(--accent-start)' }} />
                        </div>
                      </div>

                      <span
                        style={{
                          padding: '6px 12px',
                          borderRadius: '20px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          background: statusColors[p.status]?.bg || 'rgba(99,102,241,0.15)',
                          color: statusColors[p.status]?.color || 'var(--text-primary)',
                          textTransform: 'capitalize'
                        }}
                      >
                        {p.status?.replace('-', ' ')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.9rem', background: 'var(--bg-primary)', borderRadius: '12px', border: '1px dashed var(--border-subtle)' }}>
                No projects assigned to this member yet.
              </div>
            )}
          </div>

          {/* Organized Events Section */}
          <div className="glass-panel" style={{ padding: '24px', borderRadius: '16px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 16px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <LuCalendarDays style={{ color: 'var(--accent-start)' }} /> Organized Events ({organizedEvents.length})
            </h3>

            {organizedEvents.length > 0 ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '16px' }}>
                {organizedEvents.map((e) => (
                  <div
                    key={e.id}
                    style={{
                      padding: '16px',
                      borderRadius: '12px',
                      background: 'var(--bg-primary)',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '12px'
                    }}
                  >
                    <div>
                      <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '3px 8px', borderRadius: '6px', background: 'rgba(99,102,241,0.15)', color: '#6366f1', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        {e.category || 'General'}
                      </span>
                      <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)', margin: '8px 0 4px 0' }}>
                        {e.title}
                      </h4>
                      <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {e.description}
                      </p>
                    </div>

                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '4px', borderTop: '1px solid var(--border-subtle)', paddingTop: '10px' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <LuCalendar style={{ color: 'var(--accent-start)' }} /> {formatDate(e.date)} {e.time && `at ${e.time}`}
                      </span>
                      {e.location && (
                        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <LuMapPin style={{ color: 'var(--accent-start)' }} /> {e.location}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.9rem', background: 'var(--bg-primary)', borderRadius: '12px', border: '1px dashed var(--border-subtle)' }}>
                No events organized by this member yet.
              </div>
            )}
          </div>

        </div>

        {/* Right Column (Stats, Contact, Background, Skills) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
          {/* Activity Stats Card */}
          <div className="glass-panel" style={{ padding: '24px', borderRadius: '16px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 16px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <LuAward style={{ color: 'var(--accent-start)' }} /> Impact & Activity
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div style={{ background: 'var(--bg-primary)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--accent-start)' }}>{assignedProjects.length}</div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginTop: '2px' }}>Projects Assigned</div>
              </div>
              <div style={{ background: 'var(--bg-primary)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#3b82f6' }}>{organizedEvents.length}</div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginTop: '2px' }}>Events Organized</div>
              </div>
              <div style={{ background: 'var(--bg-primary)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#10b981' }}>{directReports.length}</div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginTop: '2px' }}>Direct Reports</div>
              </div>
              <div style={{ background: 'var(--bg-primary)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#8b5cf6', margin: '4px 0' }}>{member.level || 'Active'}</div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Member Level</div>
              </div>
            </div>
          </div>

          {/* Contact & Socials Card */}
          <div className="glass-panel" style={{ padding: '24px', borderRadius: '16px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 16px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <LuMail style={{ color: 'var(--accent-start)' }} /> Contact & Social Network
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '0.88rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: 'var(--text-primary)' }}>
                <LuMail style={{ color: 'var(--text-muted)', fontSize: '1.1rem' }} />
                <span style={{ wordBreak: 'break-all', fontWeight: 500 }}>{member.email}</span>
              </div>

              {member.phone && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: 'var(--text-primary)' }}>
                  <LuPhone style={{ color: 'var(--text-muted)', fontSize: '1.1rem' }} />
                  <span style={{ fontWeight: 500 }}>{member.phone}</span>
                </div>
              )}

              {member.birthDate && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: 'var(--text-primary)' }}>
                  <LuCalendar style={{ color: 'var(--text-muted)', fontSize: '1.1rem' }} />
                  <span>Born: <strong style={{ fontWeight: 600 }}>{formatDate(member.birthDate)}</strong></span>
                </div>
              )}

              {member.telegram && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <LuMessageSquare style={{ color: '#0088cc', fontSize: '1.1rem' }} />
                  <a href={`https://t.me/${member.telegram.replace('@', '')}`} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-accent)', fontWeight: 600, textDecoration: 'none' }}>
                    @{member.telegram.replace('@', '')}
                  </a>
                </div>
              )}

              {(member.socialLinks?.linkedin || member.linkedin) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <LuLink style={{ color: '#0a66c2', fontSize: '1.1rem' }} />
                  <a href={member.socialLinks?.linkedin || member.linkedin} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-accent)', fontWeight: 600, textDecoration: 'none' }}>
                    LinkedIn Profile
                  </a>
                </div>
              )}

              {(member.socialLinks?.instagram || member.instagram) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <LuShare2 style={{ color: '#e1306c', fontSize: '1.1rem' }} />
                  <a href={member.socialLinks?.instagram || member.instagram} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-accent)', fontWeight: 600, textDecoration: 'none' }}>
                    Instagram Profile
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* Academic & Location Background */}
          <div className="glass-panel" style={{ padding: '24px', borderRadius: '16px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 16px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <LuGraduationCap style={{ color: 'var(--accent-start)' }} /> Background & Location
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '0.88rem' }}>
              {member.city && (
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>City:</span>
                  <strong style={{ color: 'var(--text-primary)' }}>{member.city}</strong>
                </div>
              )}
              {member.branch && (
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Branch / Campus:</span>
                  <strong style={{ color: 'var(--text-primary)' }}>{member.branch}</strong>
                </div>
              )}
              {member.currentSchool && (
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Current School:</span>
                  <strong style={{ color: 'var(--text-primary)' }}>{member.currentSchool}</strong>
                </div>
              )}
              {member.dreamUniversity && (
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Dream University:</span>
                  <strong style={{ color: 'var(--text-primary)' }}>{member.dreamUniversity}</strong>
                </div>
              )}
              {member.major && (
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '4px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Major / Specialization:</span>
                  <strong style={{ color: 'var(--text-primary)' }}>{member.major}</strong>
                </div>
              )}
            </div>

            {/* Interests Pills */}
            {interestsList.length > 0 && (
              <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '10px' }}>
                  Interests & Hobbies
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {interestsList.map((interest, idx) => (
                    <span key={idx} style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-subtle)', padding: '4px 10px', borderRadius: '16px', fontSize: '0.78rem', color: 'var(--text-primary)', fontWeight: 500 }}>
                      {interest}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Skills & Expertise */}
          <div className="glass-panel" style={{ padding: '24px', borderRadius: '16px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 16px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <LuBriefcase style={{ color: 'var(--accent-start)' }} /> Skills & Competencies
            </h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {skillsList.map((skill) => (
                <span
                  key={skill}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '8px',
                    background: 'rgba(156, 27, 47, 0.1)',
                    color: 'var(--accent-start)',
                    border: '1px solid rgba(156, 27, 47, 0.2)',
                    fontSize: '0.82rem',
                    fontWeight: 700
                  }}
                >
                  {skill}
                </span>
              ))}
            </div>
          </div>

        </div>

      </div>

      {/* Edit Profile Modal */}
      {isEditing && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.6)',
          backdropFilter: 'blur(5px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '20px'
        }}>
          <div className="glass-panel" style={{
            width: '100%',
            maxWidth: '680px',
            maxHeight: '90vh',
            overflowY: 'auto',
            background: 'var(--bg-primary)',
            borderRadius: '20px',
            padding: '32px',
            border: '1px solid var(--border-subtle)',
            boxShadow: '0 20px 50px rgba(0,0,0,0.3)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '16px' }}>
              <h2 style={{ fontSize: '1.5rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                Edit Profile Information
              </h2>
              <button
                onClick={() => setIsEditing(false)}
                style={{ background: 'none', border: 'none', fontSize: '1.4rem', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <LuX />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              
              {/* Section: General Info */}
              <div>
                <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--accent-start)', margin: '0 0 12px 0', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  1. General & Role
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Full Name *</label>
                    <input
                      type="text"
                      required
                      value={editForm.name}
                      onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Role / Title</label>
                    <input
                      type="text"
                      disabled={!currentUser?.isAdmin && !isMyProfile}
                      value={editForm.role}
                      onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Department</label>
                    <input
                      type="text"
                      value={editForm.department}
                      onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Faculty / School</label>
                    <input
                      type="text"
                      value={editForm.faculty}
                      onChange={(e) => setEditForm({ ...editForm, faculty: e.target.value })}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                </div>
              </div>

              {/* Bio */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Professional Bio / About Me</label>
                <textarea
                  rows="3"
                  value={editForm.bio}
                  onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })}
                  placeholder="Tell your team about your responsibilities, goals, and experience..."
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem', fontFamily: 'inherit', resize: 'vertical' }}
                />
              </div>

              {/* Section: Contact & Socials */}
              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
                <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--accent-start)', margin: '0 0 12px 0', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  2. Contact & Socials
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Email</label>
                    <input
                      type="email"
                      value={editForm.email}
                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Phone Number</label>
                    <input
                      type="text"
                      value={editForm.phone}
                      onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Telegram Username (no @)</label>
                    <input
                      type="text"
                      value={editForm.telegram}
                      onChange={(e) => setEditForm({ ...editForm, telegram: e.target.value })}
                      placeholder="username"
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Birth Date</label>
                    <input
                      type="date"
                      value={editForm.birthDate}
                      onChange={(e) => setEditForm({ ...editForm, birthDate: e.target.value })}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>LinkedIn URL</label>
                    <input
                      type="url"
                      value={editForm.linkedin}
                      onChange={(e) => setEditForm({ ...editForm, linkedin: e.target.value })}
                      placeholder="https://linkedin.com/in/..."
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Instagram URL</label>
                    <input
                      type="url"
                      value={editForm.instagram}
                      onChange={(e) => setEditForm({ ...editForm, instagram: e.target.value })}
                      placeholder="https://instagram.com/..."
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                </div>
              </div>

              {/* Section: Academic & Location */}
              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
                <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--accent-start)', margin: '0 0 12px 0', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  3. Background & Academic
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>City</label>
                    <input
                      type="text"
                      value={editForm.city}
                      onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Branch / Campus</label>
                    <input
                      type="text"
                      value={editForm.branch}
                      onChange={(e) => setEditForm({ ...editForm, branch: e.target.value })}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Current School / University</label>
                    <input
                      type="text"
                      value={editForm.currentSchool}
                      onChange={(e) => setEditForm({ ...editForm, currentSchool: e.target.value })}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Dream University</label>
                    <input
                      type="text"
                      value={editForm.dreamUniversity}
                      onChange={(e) => setEditForm({ ...editForm, dreamUniversity: e.target.value })}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Major / Specialization</label>
                    <input
                      type="text"
                      value={editForm.major}
                      onChange={(e) => setEditForm({ ...editForm, major: e.target.value })}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Academic Year</label>
                    <input
                      type="text"
                      value={editForm.year}
                      onChange={(e) => setEditForm({ ...editForm, year: e.target.value })}
                      placeholder="Year 1, Year 2, etc."
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                </div>
              </div>

              {/* Section: Skills & Avatar */}
              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
                <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--accent-start)', margin: '0 0 12px 0', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  4. Skills & Media
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Skills (comma-separated)</label>
                    <input
                      type="text"
                      value={editForm.skills}
                      onChange={(e) => setEditForm({ ...editForm, skills: e.target.value })}
                      placeholder="Leadership, Public Speaking, Design"
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Interests & Hobbies (comma-separated)</label>
                    <input
                      type="text"
                      value={editForm.interests}
                      onChange={(e) => setEditForm({ ...editForm, interests: e.target.value })}
                      placeholder="Reading, Chess, Volunteering"
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Avatar Image URL</label>
                    <input
                      type="url"
                      value={editForm.avatar}
                      onChange={(e) => setEditForm({ ...editForm, avatar: e.target.value })}
                      placeholder="https://..."
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                    />
                  </div>
                </div>
              </div>

              {/* Modal Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px', borderTop: '1px solid var(--border-subtle)', paddingTop: '20px' }}>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="btn-secondary"
                  style={{ padding: '10px 20px', borderRadius: '10px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 24px', borderRadius: '10px', background: 'var(--accent-start)', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', boxShadow: '0 4px 12px rgba(156, 27, 47, 0.3)' }}
                >
                  <LuCheck /> Save Profile Changes
                </button>
              </div>

            </form>
          </div>
        </div>
      )}
    </div>
  );
}
