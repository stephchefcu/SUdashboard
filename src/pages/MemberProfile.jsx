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
  LuMapPin,
  LuPencil,
  LuX,
  LuCheck,
  LuMessageSquare,
  LuBuilding,
  LuShare2,
  LuUpload,
} from 'react-icons/lu';
import { useData } from '../context/DataContext';
import { getInitials, formatDate } from '../utils/helpers';

const DEFAULT_ADMIN_FALLBACK = {
  id: 'member-suadmin',
  name: 'SU Administrator',
  username: 'suadmin',
  role: 'Executive Admin',
  email: 'admin@studentunion.edu',
  phone: '+44 20 7946 0921',
  birthDate: '1998-05-15',
  department: 'Executive',
  city: 'London',
  branch: 'Main Campus',
  currentSchool: 'King\'s College London',
  dreamUniversity: 'Oxford University',
  major: 'Philosophy, Politics and Economics (PPE)',
  year: 'Year 3',
  level: 'Senior Executive',
  skills: ['Leadership', 'Event Management', 'Governance', 'Budgeting'],
  interests: ['Student Welfare', 'Public Speaking', 'Strategic Planning'],
  socialLinks: {
    linkedin: 'https://linkedin.com',
    instagram: 'https://instagram.com'
  }
};

export default function MemberProfile() {
  const { memberId } = useParams();
  const navigate = useNavigate();
  const { members = [], currentUser, saveMember, settings } = useData();

  const isMyProfile = !memberId || memberId === 'profile' || memberId === 'me' || memberId === currentUser?.id || memberId === currentUser?.uid;
  const currentAdmin = currentUser || DEFAULT_ADMIN_FALLBACK;

  const member = useMemo(() => {
    if (isMyProfile) {
      if (!currentUser) return DEFAULT_ADMIN_FALLBACK;
      // ALWAYS extract info directly from database (members array)
      const dbMember = members.find(m => m && (
        m.id === currentUser.id ||
        m.id === currentUser.uid ||
        m.uid === currentUser.uid ||
        (m.email && currentUser.email && m.email.toLowerCase() === currentUser.email.toLowerCase()) ||
        (m.username && currentUser.username && m.username.toLowerCase() === currentUser.username.toLowerCase())
      ));
      return dbMember || currentUser || DEFAULT_ADMIN_FALLBACK;
    }
    return members.find((m) => m && (m.id === memberId || m.username === memberId || m.uid === memberId)) || currentAdmin;
  }, [members, memberId, isMyProfile, currentUser, currentAdmin]);

  const canEdit = isMyProfile || currentUser?.isAdmin;

  // Dropdown options from database settings (matching registration)
  const availableDepartments = settings?.departments || [
    'Executive',
    'Events',
    'PR & Media',
    'Academic',
    'Welfare',
    'Sports',
    'Finance',
    'General',
  ];
  const availableCities = settings?.cities || [
    'Tashkent',
    'Samarkand',
    'Bukhara',
    'Fergana',
    'Namangan',
    'Andijan',
  ];
  const availableBranches = settings?.branches || [
    'Main Campus',
    'North Campus',
    'South Campus',
    'City Center',
  ];

  // Edit State (Matching exact registration structure)
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [managerSearch, setManagerSearch] = useState('');
  const [showManagerDropdown, setShowManagerDropdown] = useState(false);
  const [avatarError, setAvatarError] = useState('');

  const handleOpenEdit = () => {
    // Always extract latest info directly from db
    const dbMember = members.find(m => m && (
      m.id === member.id ||
      m.uid === member.uid ||
      (m.email && member.email && m.email.toLowerCase() === member.email.toLowerCase()) ||
      (m.username && member.username && m.username.toLowerCase() === member.username.toLowerCase())
    )) || member;

    setEditForm({
      name: dbMember.name || '',
      username: dbMember.username || '',
      email: dbMember.email || '',
      phone: dbMember.phone || '',
      birthDate: dbMember.birthDate || '',
      department: dbMember.department || availableDepartments[0] || 'General',
      role: dbMember.role || '',
      reportsTo: dbMember.reportsTo || null,
      city: dbMember.city || availableCities[0] || 'Tashkent',
      branch: dbMember.branch || availableBranches[0] || 'Main Campus',
      currentSchool: dbMember.currentSchool || '',
      dreamUniversity: dbMember.dreamUniversity || '',
      major: dbMember.major || dbMember.faculty || '',
      year: dbMember.year || '',
      level: dbMember.level || '',
      skills: Array.isArray(dbMember.skills) ? dbMember.skills.join(', ') : (dbMember.skills || ''),
      interests: Array.isArray(dbMember.interests) ? dbMember.interests.join(', ') : (dbMember.interests || ''),
      avatar: dbMember.avatar || '',
      socialLinkedin: dbMember.socialLinks?.linkedin || dbMember.linkedin || '',
      socialInstagram: dbMember.socialLinks?.instagram || dbMember.instagram || ''
    });
    setAvatarError('');
    setIsEditing(true);
  };

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        setAvatarError('Image size must be under 2MB');
        return;
      }
      setAvatarError('');
      const reader = new FileReader();
      reader.onloadend = () => {
        setEditForm(prev => ({ ...prev, avatar: reader.result }));
      };
      reader.readAsDataURL(file);
    }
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
      faculty: editForm.major, // Keep synchronized
      skills: skillsArray,
      interests: interestsArray,
      socialLinks: {
        linkedin: editForm.socialLinkedin || '',
        instagram: editForm.socialInstagram || ''
      }
    };

    if (saveMember) {
      await saveMember(updatedMember);
    }
    setIsEditing(false);
  };

  const reportsTo = useMemo(() => {
    if (!member || !member.reportsTo) return null;
    return members.find((m) => m.id === member.reportsTo);
  }, [members, member]);

  const directReports = useMemo(() => {
    if (!member) return [];
    return members.filter((m) => m.reportsTo === member.id);
  }, [members, member]);

  const filteredManagers = useMemo(() => {
    if (!managerSearch.trim()) return members;
    const q = managerSearch.toLowerCase();
    return members.filter(m => 
      (m.name && m.name.toLowerCase().includes(q)) ||
      (m.role && m.role.toLowerCase().includes(q)) ||
      (m.department && m.department.toLowerCase().includes(q))
    );
  }, [members, managerSearch]);

  const selectedManager = useMemo(() => {
    if (!editForm.reportsTo) return null;
    return members.find(m => m.id === editForm.reportsTo) || null;
  }, [members, editForm.reportsTo]);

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
        background: 'linear-gradient(135deg, #9c1b2f 0%, #63101e 50%, #1e293b 100%)',
        border: '1px solid var(--border-subtle)',
        boxShadow: '0 10px 30px rgba(0,0,0,0.12)',
        marginBottom: '28px',
        padding: '36px 32px'
      }}>
        {/* Hero Content Box */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '24px', position: 'relative', zIndex: 2 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '24px' }}>
            {/* Avatar */}
            <div style={{
              width: '120px',
              height: '120px',
              borderRadius: '50%',
              border: '4px solid rgba(255, 255, 255, 0.2)',
              boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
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
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                {/* NAME IS WHITE AS REQUESTED */}
                <h1 style={{ fontSize: '2.4rem', fontWeight: 800, color: '#ffffff', margin: 0, letterSpacing: '-0.5px' }}>
                  {member.name}
                </h1>
                {member.year && (
                  <span style={{ fontSize: '0.78rem', padding: '4px 10px', borderRadius: '6px', background: 'rgba(255, 255, 255, 0.15)', color: '#ffffff', fontWeight: 600, border: '1px solid rgba(255, 255, 255, 0.2)' }}>
                    {member.year}
                  </span>
                )}
              </div>
              
              {/* Union Title / Role */}
              {member.role && (
                <div style={{ fontSize: '1.15rem', color: '#fca5a5', fontWeight: 600, marginTop: '6px' }}>
                  {member.role}
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', marginTop: '12px', fontSize: '0.88rem', color: 'rgba(255, 255, 255, 0.85)' }}>
                {member.department && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <LuBriefcase style={{ color: '#fca5a5' }} /> {member.department} Department
                  </span>
                )}
                {member.branch && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <LuBuilding style={{ color: '#fca5a5' }} /> {member.branch}
                  </span>
                )}
                {member.city && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <LuMapPin style={{ color: '#fca5a5' }} /> {member.city}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Action Buttons (Only Edit Profile - Send Email Removed) */}
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            {canEdit && (
              <button
                onClick={handleOpenEdit}
                className="btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 24px', borderRadius: '12px', background: '#ffffff', color: '#9c1b2f', border: 'none', fontWeight: 700, cursor: 'pointer', boxShadow: '0 4px 16px rgba(0, 0, 0, 0.2)' }}
              >
                <LuPencil /> Edit Profile
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Database Information Grid (All DB Info Displayed) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '24px', alignItems: 'start' }}>
        
        {/* Card 1: Identity & Contact */}
        <div className="glass-panel" style={{ padding: '28px', borderRadius: '20px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <LuUser style={{ color: 'var(--accent-start)', fontSize: '1.3rem' }} /> 1. Identity &amp; Contact
          </h3>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', fontSize: '0.9rem' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Full Name</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.name || '—'}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Username</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.username ? `@${member.username}` : '—'}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px', fontSize: '0.9rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Email Address</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)', wordBreak: 'break-all' }}>{member.email || '—'}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', fontSize: '0.9rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Phone Number</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.phone || '—'}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Birth Date</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.birthDate ? formatDate(member.birthDate) : '—'}</div>
            </div>
          </div>

          {member.telegram && (
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '14px', fontSize: '0.9rem' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Telegram Username</div>
              <a href={`https://t.me/${member.telegram.replace('@', '')}`} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-accent)', fontWeight: 700, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <LuMessageSquare style={{ color: '#0088cc' }} /> @{member.telegram.replace('@', '')}
              </a>
            </div>
          )}
        </div>

        {/* Card 2: Union Assignment & Location */}
        <div className="glass-panel" style={{ padding: '28px', borderRadius: '20px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <LuBuilding style={{ color: 'var(--accent-start)', fontSize: '1.3rem' }} /> 2. Union Assignment &amp; Location
          </h3>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', fontSize: '0.9rem' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Department</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.department || 'General'}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Union Title / Role</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.role || '—'}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', fontSize: '0.9rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>City</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.city || '—'}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Branch / Campus</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.branch || '—'}</div>
            </div>
          </div>

          {/* Reporting Structure */}
          {(reportsTo || directReports.length > 0) && (
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px' }}>
              {reportsTo && (
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
                    Reports To (Manager / Lead)
                  </div>
                  <div
                    onClick={() => navigate(`/app/profile/${reportsTo.id}`)}
                    className="hover-card-bg"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '10px 12px',
                      borderRadius: '12px',
                      background: 'var(--bg-primary)',
                      border: '1px solid var(--border-subtle)',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: '#9c1b2f', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.8rem', flexShrink: 0 }}>
                      {reportsTo.avatar ? <img src={reportsTo.avatar} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : getInitials(reportsTo.name)}
                    </div>
                    <div style={{ overflow: 'hidden' }}>
                      <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{reportsTo.name}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{reportsTo.role}</div>
                    </div>
                  </div>
                </div>
              )}

              {directReports.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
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

        {/* Card 3: Academic & Personal Background */}
        <div className="glass-panel" style={{ padding: '28px', borderRadius: '20px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <LuGraduationCap style={{ color: 'var(--accent-start)', fontSize: '1.3rem' }} /> 3. Academic &amp; Personal Background
          </h3>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', fontSize: '0.9rem' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Current School / College</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.currentSchool || '—'}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Dream University / Ambition</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.dreamUniversity || '—'}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', fontSize: '0.9rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Major / Faculty</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.major || member.faculty || '—'}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>Academic Year / Level</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{member.year || member.level || '—'}</div>
            </div>
          </div>

          {/* Interests Pills */}
          {interestsList.length > 0 && (
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>Interests &amp; Hobbies</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {interestsList.map((interest, idx) => (
                  <span key={idx} style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-subtle)', padding: '5px 12px', borderRadius: '16px', fontSize: '0.8rem', color: 'var(--text-primary)', fontWeight: 600 }}>
                    {interest}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Skills & Competencies */}
          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>Skills &amp; Competencies</div>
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

        {/* Card 4: Profile Picture & Social Links */}
        <div className="glass-panel" style={{ padding: '28px', borderRadius: '20px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, borderBottom: '1px solid var(--border-subtle)', paddingBottom: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <LuShare2 style={{ color: 'var(--accent-start)', fontSize: '1.3rem' }} /> 4. Profile Picture &amp; Social Links
          </h3>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px', background: 'var(--bg-primary)', borderRadius: '16px', border: '1px solid var(--border-subtle)' }}>
            <div style={{ width: '60px', height: '60px', borderRadius: '50%', background: 'var(--accent-start)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '1.4rem', overflow: 'hidden', flexShrink: 0 }}>
              {member.avatar ? <img src={member.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : getInitials(member.name)}
            </div>
            <div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.95rem' }}>Official Profile Picture</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Verified Student Union Identity</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
            {(member.socialLinks?.linkedin || member.linkedin) ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <LuLink style={{ color: '#0a66c2', fontSize: '1.2rem' }} />
                <a href={member.socialLinks?.linkedin || member.linkedin} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-accent)', fontWeight: 700, textDecoration: 'none', wordBreak: 'break-all' }}>
                  {member.socialLinks?.linkedin || member.linkedin}
                </a>
              </div>
            ) : (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>No LinkedIn URL provided.</div>
            )}

            {(member.socialLinks?.instagram || member.instagram) ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '4px' }}>
                <LuShare2 style={{ color: '#e1306c', fontSize: '1.2rem' }} />
                <a href={member.socialLinks?.instagram || member.instagram} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-accent)', fontWeight: 700, textDecoration: 'none', wordBreak: 'break-all' }}>
                  {member.socialLinks?.instagram || member.instagram}
                </a>
              </div>
            ) : (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>No Instagram URL provided.</div>
            )}
          </div>
        </div>

      </div>

      {/* Edit Profile Modal (Exactly as in Registration Form) */}
      {isEditing && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.65)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '20px'
        }}>
          <div className="glass-panel" style={{
            width: '100%',
            maxWidth: '1080px',
            maxHeight: '92vh',
            overflowY: 'auto',
            background: '#ffffff',
            borderRadius: '24px',
            padding: '36px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 25px 60px rgba(0,0,0,0.3)',
            color: '#0f172a'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '28px', borderBottom: '1px solid #e2e8f0', paddingBottom: '18px' }}>
              <div>
                <h2 style={{ fontSize: '1.8rem', fontWeight: 800, margin: 0, color: '#0f172a', fontFamily: 'var(--font-heading)' }}>
                  Edit Member Profile
                </h2>
                <p style={{ color: '#64748b', fontSize: '0.95rem', margin: '4px 0 0 0' }}>
                  Update official Student Union database information
                </p>
              </div>
              <button
                onClick={() => setIsEditing(false)}
                style={{ background: 'none', border: 'none', fontSize: '1.6rem', color: '#64748b', cursor: 'pointer' }}
              >
                <LuX />
              </button>
            </div>

            <form onSubmit={handleSaveProfile}>
              
              {/* 4 Sections Exactly Like Registration */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '24px', marginBottom: '32px' }}>
                
                {/* SECTION 1: IDENTITY & CONTACT */}
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '20px', padding: '32px', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid #f1f5f9', paddingBottom: '14px', margin: 0, fontFamily: 'var(--font-heading)' }}>
                    1. Identity &amp; Contact
                  </h3>
                  
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Full Name *</label>
                      <input
                        required
                        type="text"
                        value={editForm.name}
                        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Username *</label>
                      <input
                        required
                        type="text"
                        value={editForm.username}
                        onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Email Address *</label>
                    <input
                      required
                      type="email"
                      value={editForm.email}
                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                      className="form-input"
                      style={{ margin: 0 }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Phone Number *</label>
                      <input
                        required
                        type="text"
                        value={editForm.phone}
                        onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Birth Date *</label>
                      <input
                        required
                        type="date"
                        value={editForm.birthDate}
                        onChange={(e) => setEditForm({ ...editForm, birthDate: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 2: UNION ASSIGNMENT & LOCATION */}
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '20px', padding: '32px', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid #f1f5f9', paddingBottom: '14px', margin: 0, fontFamily: 'var(--font-heading)' }}>
                    2. Union Assignment &amp; Location
                  </h3>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Department *</label>
                      <select
                        required
                        value={editForm.department}
                        onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                        className="form-select"
                        style={{ margin: 0, width: '100%' }}
                      >
                        {availableDepartments.map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Union Title / Role *</label>
                      <input
                        required
                        type="text"
                        value={editForm.role}
                        onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>
                  </div>

                  {/* Reports To Searchable Dropdown */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                      Reports To (Manager / Lead)
                    </label>
                    {selectedManager ? (
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 16px',
                        background: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        borderRadius: '12px',
                        width: '100%'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div style={{
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            background: '#9c1b2f',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 700,
                            fontSize: '0.9rem'
                          }}>
                            {selectedManager.name ? selectedManager.name.charAt(0).toUpperCase() : 'M'}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0f172a' }}>{selectedManager.name}</div>
                            <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{selectedManager.role || 'Member'} • {selectedManager.department || 'General'}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditForm({ ...editForm, reportsTo: null })}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#9c1b2f',
                            cursor: 'pointer',
                            fontSize: '0.82rem',
                            fontWeight: 700,
                            padding: '6px 12px',
                            borderRadius: '6px',
                            textDecoration: 'underline'
                          }}
                        >
                          Change / Clear
                        </button>
                      </div>
                    ) : (
                      <div style={{ position: 'relative' }}>
                        <input
                          type="text"
                          placeholder="🔍 Search people by name, role, or department... (Leave blank if None)"
                          value={managerSearch}
                          onChange={(e) => { setManagerSearch(e.target.value); setShowManagerDropdown(true); }}
                          onFocus={() => setShowManagerDropdown(true)}
                          onBlur={() => setTimeout(() => setShowManagerDropdown(false), 250)}
                          className="form-input"
                          style={{ margin: 0, width: '100%', paddingLeft: '14px', background: '#ffffff' }}
                        />
                        {showManagerDropdown && (
                          <div style={{
                            position: 'absolute',
                            top: '100%',
                            left: 0,
                            right: 0,
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            borderRadius: '12px',
                            boxShadow: '0 12px 30px rgba(0,0,0,0.12)',
                            zIndex: 100,
                            maxHeight: '240px',
                            overflowY: 'auto',
                            marginTop: '6px'
                          }}>
                            <div
                              onClick={() => {
                                setEditForm({ ...editForm, reportsTo: null });
                                setShowManagerDropdown(false);
                                setManagerSearch('');
                              }}
                              style={{
                                padding: '12px 16px',
                                cursor: 'pointer',
                                borderBottom: '1px solid #f1f5f9',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                background: '#fffcfc',
                                color: '#9c1b2f',
                                fontWeight: 700,
                                fontSize: '0.84rem'
                              }}
                            >
                              <span>🏢 None / Executive Leadership (Report directly to Board)</span>
                            </div>
                            {filteredManagers.map(m => (
                              <div
                                key={m.id}
                                onClick={() => {
                                  setEditForm({ ...editForm, reportsTo: m.id });
                                  setShowManagerDropdown(false);
                                  setManagerSearch('');
                                }}
                                style={{
                                  padding: '12px 16px',
                                  cursor: 'pointer',
                                  borderBottom: '1px solid #f1f5f9',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  background: '#ffffff'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.background = '#f8fafc'}
                                onMouseLeave={(e) => e.currentTarget.style.background = '#ffffff'}
                              >
                                <div>
                                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#0f172a' }}>{m.name}</div>
                                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{m.role || 'Member'} • {m.department || 'General'}</div>
                                </div>
                                <span style={{ fontSize: '0.72rem', background: '#f1f5f9', padding: '4px 10px', borderRadius: '12px', color: '#475569', fontWeight: 700 }}>Select</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>City *</label>
                      <select
                        required
                        value={editForm.city}
                        onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
                        className="form-select"
                        style={{ margin: 0, width: '100%' }}
                      >
                        {availableCities.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Branch / Campus *</label>
                      <select
                        required
                        value={editForm.branch}
                        onChange={(e) => setEditForm({ ...editForm, branch: e.target.value })}
                        className="form-select"
                        style={{ margin: 0, width: '100%' }}
                      >
                        {availableBranches.map((b) => (
                          <option key={b} value={b}>{b}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* SECTION 3: ACADEMIC & PERSONAL BACKGROUND */}
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '20px', padding: '32px', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid #f1f5f9', paddingBottom: '14px', margin: 0, fontFamily: 'var(--font-heading)' }}>
                    3. Academic &amp; Personal Background
                  </h3>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Current School / College *</label>
                      <input
                        required
                        type="text"
                        value={editForm.currentSchool}
                        onChange={(e) => setEditForm({ ...editForm, currentSchool: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Dream University / Ambition *</label>
                      <input
                        required
                        type="text"
                        value={editForm.dreamUniversity}
                        onChange={(e) => setEditForm({ ...editForm, dreamUniversity: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Major / Faculty *</label>
                    <input
                      required
                      type="text"
                      value={editForm.major}
                      onChange={(e) => setEditForm({ ...editForm, major: e.target.value })}
                      className="form-input"
                      style={{ margin: 0 }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Interests * (comma separated)</label>
                      <input
                        required
                        type="text"
                        value={editForm.interests}
                        onChange={(e) => setEditForm({ ...editForm, interests: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Skills &amp; Competencies *</label>
                      <input
                        required
                        type="text"
                        value={editForm.skills}
                        onChange={(e) => setEditForm({ ...editForm, skills: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 4: PROFILE PICTURE & SOCIAL LINKS */}
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '20px', padding: '32px', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid #f1f5f9', paddingBottom: '14px', margin: 0, fontFamily: 'var(--font-heading)' }}>
                    4. Profile Picture &amp; Social Links
                  </h3>

                  <div style={{ padding: '20px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px' }}>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: '#0f172a', marginBottom: '14px' }}>
                      Profile Picture *
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '18px', flexWrap: 'wrap' }}>
                      <div style={{ width: '72px', height: '72px', borderRadius: '50%', background: '#f1f5f9', border: '1px solid #cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0, fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>
                        {editForm.avatar ? (
                          <img src={editForm.avatar} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          'No Photo'
                        )}
                      </div>

                      <div style={{ flex: 1, minWidth: '220px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div>
                          <label style={{ background: '#9c1b2f', color: '#ffffff', padding: '10px 20px', borderRadius: '8px', fontSize: '0.88rem', fontWeight: 700, cursor: 'pointer', display: 'inline-block', transition: 'all 0.2s', boxShadow: '0 2px 8px rgba(156, 27, 47, 0.25)' }}>
                            Upload Photo From Device
                            <input type="file" accept="image/*" onChange={handleImageUpload} style={{ display: 'none' }} />
                          </label>
                        </div>
                        {avatarError && <span style={{ fontSize: '0.78rem', color: '#9c1b2f', fontWeight: 600 }}>{avatarError}</span>}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>LinkedIn URL (Optional)</label>
                      <input
                        type="url"
                        value={editForm.socialLinkedin}
                        onChange={(e) => setEditForm({ ...editForm, socialLinkedin: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Instagram URL (Optional)</label>
                      <input
                        type="url"
                        value={editForm.socialInstagram}
                        onChange={(e) => setEditForm({ ...editForm, socialInstagram: e.target.value })}
                        className="form-input"
                        style={{ margin: 0 }}
                      />
                    </div>
                  </div>
                </div>

              </div>

              {/* Modal Save/Cancel Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '14px', borderTop: '1px solid #e2e8f0', paddingTop: '24px' }}>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  style={{ padding: '12px 24px', borderRadius: '12px', background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', fontWeight: 700, cursor: 'pointer', fontSize: '0.95rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 32px', borderRadius: '12px', background: '#9c1b2f', color: '#ffffff', border: 'none', fontWeight: 700, cursor: 'pointer', fontSize: '0.95rem', boxShadow: '0 4px 16px rgba(156, 27, 47, 0.3)' }}
                >
                  <LuCheck size={18} /> Save Profile Changes
                </button>
              </div>

            </form>
          </div>
        </div>
      )}
    </div>
  );
}
