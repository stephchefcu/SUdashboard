import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LuChevronLeft,
  LuMail,
  LuPhone,
  LuCalendarDays,
  LuGraduationCap,
  LuLinkedin,
  LuInstagram,
  LuUser,
  LuBriefcase,
  LuKanban,
  LuPencil,
  LuLogOut,
  LuCheck,
  LuPlus,
  LuTrash2,
  LuFolder,
  LuListTodo,
  LuUsers,
  LuMegaphone,
  LuCalendar,
  LuMapPin,
  LuClock
} from 'react-icons/lu';
import Modal from '../components/Modal';
import { useData } from '../context/DataContext';
import { getInitials } from '../utils/helpers';

export default function MembersPage() {
  const {
    members = [],
    saveMember,
    projects = [],
    events = [],
    announcements = [],
    saveProject,
    currentUser,
    authLoading,
    login,
    logout,
    register
  } = useData();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [authError, setAuthError] = useState(false);

  // Layout states
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState('Overview');
  const [toast, setToast] = useState(null);

  // Profile Edit Modal State
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editForm, setEditForm] = useState({});

  // Subtask Input states (project ID mapping to subtask text)
  const [newSubtaskTexts, setNewSubtaskTexts] = useState({});

  // Toast Helper
  const showToast = (message) => {
    setToast(message);
    setTimeout(() => {
      setToast(null);
    }, 3000);
  };

  const currentMember = currentUser;
  const isAuthenticated = !!currentUser;

  // CRIT-05 Fix: Asynchronous session validation inside useEffect
  useEffect(() => {
    if (isAuthenticated && !authLoading && !currentMember && members.length > 0) {
      logout();
    }
  }, [isAuthenticated, authLoading, currentMember, members.length, logout]);

  // Projects assigned to this member
  const assignedProjects = useMemo(() => {
    if (!currentMember) return [];
    return projects.filter((p) => p.assignedMembers?.includes(currentMember.id));
  }, [projects, currentMember]);

  // Events organized by this member
  const organizedEvents = useMemo(() => {
    if (!currentMember) return [];
    return events.filter((e) => e.organizer === currentMember.id);
  }, [events, currentMember]);

  // Department colleagues
  const departmentColleagues = useMemo(() => {
    if (!currentMember) return [];
    return members.filter(
      (m) => m.department === currentMember.department && m.id !== currentMember.id
    );
  }, [members, currentMember]);

  // Sorted Announcements (newest first)
  const sortedAnnouncements = useMemo(() => {
    return [...announcements].sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [announcements]);

  // Reporting hierarchy
  const reportsTo = useMemo(() => {
    if (!currentMember || !currentMember.reportsTo) return null;
    return members.find((m) => m.id === currentMember.reportsTo);
  }, [members, currentMember]);

  const directReports = useMemo(() => {
    if (!currentMember) return [];
    return members.filter((m) => m.reportsTo === currentMember.id);
  }, [members, currentMember]);

  // Banners are styled to be clean white and minimalistic

  // Stats selectors
  const activeProjectsCount = useMemo(() => {
    return assignedProjects.filter((p) => p.status !== 'done').length;
  }, [assignedProjects]);

  const completedProjectsCount = useMemo(() => {
    return assignedProjects.filter((p) => p.status === 'done').length;
  }, [assignedProjects]);

  const handleLogin = async (e) => {
    e.preventDefault();
    try {
      setAuthError(false);
      if (isSignUp) {
        await register(username.trim(), password, name.trim());
        showToast('Account created successfully!');
      } else {
        await login(username.trim(), password);
        showToast('Welcome back!');
      }
    } catch (err) {
      console.error('Auth error:', err);
      setAuthError(true);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  // EDIT PROFILE HANDLERS
  const handleOpenEdit = () => {
    if (!currentMember) return;
    setEditForm({
      phone: currentMember.phone || '',
      bio: currentMember.bio || '',
      skills: Array.isArray(currentMember.skills) ? currentMember.skills.join(', ') : currentMember.skills || '',
      year: currentMember.year || '',
      faculty: currentMember.faculty || '',
      linkedin: currentMember.socialLinks?.linkedin || '',
      instagram: currentMember.socialLinks?.instagram || '',
      birthDate: currentMember.birthDate || '',
      telegram: currentMember.telegram || '',
      city: currentMember.city || '',
      branch: currentMember.branch || '',
      currentSchool: currentMember.currentSchool || '',
      dreamUniversity: currentMember.dreamUniversity || '',
      major: currentMember.major || '',
      interests: currentMember.interests || ''
    });
    setEditModalOpen(true);
  };

  const handleSaveProfile = () => {
    if (!currentMember) return;
    const updatedMember = {
      ...currentMember,
      phone: editForm.phone,
      bio: editForm.bio,
      year: editForm.year,
      faculty: editForm.faculty,
      skills: typeof editForm.skills === 'string'
        ? editForm.skills.split(',').map((s) => s.trim()).filter(Boolean)
        : editForm.skills || [],
      socialLinks: {
        linkedin: editForm.linkedin,
        instagram: editForm.instagram
      },
      birthDate: editForm.birthDate,
      telegram: editForm.telegram,
      city: editForm.city,
      branch: editForm.branch,
      currentSchool: editForm.currentSchool,
      dreamUniversity: editForm.dreamUniversity,
      major: editForm.major,
      interests: editForm.interests
    };
    saveMember(updatedMember);
    window.sessionStorage.setItem('su-member-user', JSON.stringify(updatedMember));
    setEditModalOpen(false);
    showToast('Your profile has been updated!');
  };

  const handleFormChange = (field, value) => {
    setEditForm((prev) => ({ ...prev, [field]: value }));
  };

  // PROJECT WORKSPACE HANDLERS
  const handleProjectStatusChange = (project, newStatus) => {
    const updatedProject = {
      ...project,
      status: newStatus,
      progress: newStatus === 'done' ? 100 : newStatus === 'todo' ? 0 : project.progress
    };
    saveProject(updatedProject);
    showToast(`Project status updated to ${newStatus}`);
  };

  const handleProjectProgressChange = (project, newProgress) => {
    const progressVal = parseInt(newProgress);
    const updatedProject = {
      ...project,
      progress: isNaN(progressVal) ? project.progress : progressVal,
      status: progressVal === 100 ? 'done' : progressVal === 0 ? 'todo' : project.status
    };
    saveProject(updatedProject);
  };

  // SUBTASK CHECKLIST HANDLERS
  const handleAddSubtask = (project, e) => {
    e.preventDefault();
    const txt = (newSubtaskTexts[project.id] || '').trim();
    if (!txt) return;

    const existingSubtasks = project.subtasks || [];
    const newSubtask = {
      id: `st-${Date.now()}`,
      text: txt,
      done: false
    };

    const updatedSubtasks = [...existingSubtasks, newSubtask];
    updateProjectSubtasks(project, updatedSubtasks);

    setNewSubtaskTexts((prev) => ({ ...prev, [project.id]: '' }));
  };

  const handleToggleSubtask = (project, subtaskId) => {
    const existingSubtasks = project.subtasks || [];
    const updatedSubtasks = existingSubtasks.map((st) =>
      st.id === subtaskId ? { ...st, done: !st.done } : st
    );
    updateProjectSubtasks(project, updatedSubtasks);
  };

  const handleDeleteSubtask = (project, subtaskId) => {
    const existingSubtasks = project.subtasks || [];
    const updatedSubtasks = existingSubtasks.filter((st) => st.id !== subtaskId);
    updateProjectSubtasks(project, updatedSubtasks);
  };

  const updateProjectSubtasks = (project, updatedSubtasks) => {
    const total = updatedSubtasks.length;
    const completed = updatedSubtasks.filter((s) => s.done).length;

    // Automatically recalculate project progress if subtasks exist
    const autoProgress = total > 0 ? Math.round((completed / total) * 100) : project.progress;
    const autoStatus =
      autoProgress === 100 ? 'done' : autoProgress === 0 ? 'todo' : project.status;

    const updatedProject = {
      ...project,
      subtasks: updatedSubtasks,
      progress: autoProgress,
      status: autoStatus
    };

    saveProject(updatedProject);
    showToast('Project checklist updated!');
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  };

  if (authLoading) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        background: 'var(--bg-secondary)',
        fontFamily: 'var(--font-body)',
        color: 'var(--text-secondary)',
        fontWeight: 600
      }}>
        Loading Workspace Session...
      </div>
    );
  }

  // 1. RENDER PREMIUM DARK GLASSMORPHIC LOGIN GATE (REDESIGNED TO MINIMAL WHITE THEME)
  if (!isAuthenticated) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        background: 'var(--bg-secondary)',
        padding: '24px',
        fontFamily: 'var(--font-body)'
      }}>
        {/* Brand Link instead of Back to Portal button */}
        <div
          onClick={() => navigate('/')}
          style={{
            position: 'absolute',
            top: '28px',
            left: '28px',
            fontFamily: 'var(--font-heading)',
            fontSize: '1.25rem',
            fontWeight: 800,
            color: 'var(--text-primary)',
            cursor: 'pointer',
            letterSpacing: '-0.03em',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            zIndex: 10
          }}
        >
          <img src="/logo.png" alt="Logo" style={{ width: '32px', height: '32px', borderRadius: '6px' }} />
          Student Union Team
        </div>

        <div style={{
          background: '#ffffff',
          border: '1px solid var(--border-subtle)',
          borderRadius: '24px',
          padding: '40px',
          width: '100%',
          maxWidth: '420px',
          boxShadow: 'var(--shadow-sm)',
          zIndex: 5,
          position: 'relative'
        }}>
          <div style={{ textAlign: 'center', marginBottom: '32px' }}>
            <div style={{
              width: '68px',
              height: '68px',
              borderRadius: '18px',
              margin: '0 auto 16px',
              overflow: 'hidden',
              border: '1px solid var(--border-subtle)'
            }}>
              <img src="/logo.png" alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
            <h2 style={{
              fontSize: '1.5rem',
              fontWeight: 750,
              color: 'var(--text-primary)',
              marginBottom: '8px',
              letterSpacing: '-0.02em',
              fontFamily: 'var(--font-heading)'
            }}>
              {isSignUp ? 'Member Registration' : 'Workspace Sign In'}
            </h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              {isSignUp ? 'Create your student union member account.' : 'Access your personal control center.'}
            </p>
          </div>

          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {isSignUp && (
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Full Name</label>
                <input
                  type="text"
                  placeholder="Enter your full name"
                  value={name}
                  onChange={(e) => { setName(e.target.value); setAuthError(false); }}
                  style={{
                    width: '100%',
                    padding: '12px 16px',
                    borderRadius: '10px',
                    border: authError ? '1px solid #ef4444' : '1px solid var(--border-subtle)',
                    background: '#ffffff',
                    fontSize: '0.9rem',
                    color: 'var(--text-primary)',
                    outline: 'none',
                    transition: 'all 0.2s'
                  }}
                  required={isSignUp}
                />
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Email</label>
              <input
                type="email"
                placeholder="e.g. member@university.ac.uk"
                value={username}
                onChange={(e) => { setUsername(e.target.value); setAuthError(false); }}
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  borderRadius: '10px',
                  border: authError ? '1px solid #ef4444' : '1px solid var(--border-subtle)',
                  background: '#ffffff',
                  fontSize: '0.9rem',
                  color: 'var(--text-primary)',
                  outline: 'none',
                  transition: 'all 0.2s'
                }}
                autoFocus
                required
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Password</label>
              <input
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setAuthError(false); }}
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  borderRadius: '10px',
                  border: authError ? '1px solid #ef4444' : '1px solid var(--border-subtle)',
                  background: '#ffffff',
                  fontSize: '0.9rem',
                  color: 'var(--text-primary)',
                  outline: 'none',
                  transition: 'all 0.2s'
                }}
                required
              />
            </div>

            {authError && (
              <p style={{ fontSize: '0.8rem', color: '#ef4444', margin: 0, textAlign: 'center', fontWeight: 500 }}>
                {isSignUp ? 'Registration failed. Email might be in use or password too weak.' : 'Invalid credentials. Please verify database login.'}
              </p>
            )}

            <button
              type="submit"
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '10px',
                background: '#9c1b2f',
                color: '#ffffff',
                fontWeight: 600,
                fontSize: '0.9rem',
                border: 'none',
                cursor: 'pointer',
                marginTop: '8px',
                transition: 'all 0.2s'
              }}
            >
              {isSignUp ? 'Sign Up as Member' : 'Sign In'}
            </button>
          </form>

          <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)', textAlign: 'center' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
              <button
                type="button"
                onClick={() => { setIsSignUp(!isSignUp); setAuthError(false); }}
                style={{ background: 'none', border: 'none', color: 'var(--accent-start)', fontWeight: 700, cursor: 'pointer', textDecoration: 'underline' }}
              >
                {isSignUp ? 'Sign In' : 'Register Here'}
              </button>
            </span>
          </div>
        </div>
      </div>
    );
  }

  // 2. RENDER THE HIGH-END PERSONAL CONTROL CENTER (WORKSPACE)
  return (
    <div className="app-layout">
      {/* Sidebar navigation element (matching admin panel design) */}
      <aside className={`sidebar${collapsed ? ' sidebar-collapsed' : ''}`}>
        <div
          className="sidebar-brand"
          onClick={() => navigate('/')}
          style={{ cursor: 'pointer', padding: '16px 20px', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '10px' }}
        >
          <img src="/logo.png" alt="Logo" style={{ width: '28px', height: '28px', borderRadius: '4px' }} />
          {!collapsed && (
            <span className="sidebar-brand-text" style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
              Student Union Team
            </span>
          )}
        </div>

        <nav className="sidebar-nav">
          <button
            onClick={() => setActiveTab('Overview')}
            className={`sidebar-item ${activeTab === 'Overview' ? 'active' : ''}`}
            title={collapsed ? 'Overview' : undefined}
          >
            <span className="sidebar-item-icon"><LuUser /></span>
            {!collapsed && <span>Overview</span>}
          </button>

          <button
            onClick={() => setActiveTab('Projects & Tasks')}
            className={`sidebar-item ${activeTab === 'Projects & Tasks' ? 'active' : ''}`}
            title={collapsed ? 'Projects & Tasks' : undefined}
          >
            <span className="sidebar-item-icon"><LuKanban /></span>
            {!collapsed && <span>Projects & Tasks</span>}
          </button>

          <button
            onClick={() => setActiveTab('My Events')}
            className={`sidebar-item ${activeTab === 'My Events' ? 'active' : ''}`}
            title={collapsed ? 'My Events' : undefined}
          >
            <span className="sidebar-item-icon"><LuCalendarDays /></span>
            {!collapsed && <span>My Events</span>}
          </button>

          <button
            onClick={() => setActiveTab('Department Directory')}
            className={`sidebar-item ${activeTab === 'Department Directory' ? 'active' : ''}`}
            title={collapsed ? 'Department Directory' : undefined}
          >
            <span className="sidebar-item-icon"><LuUsers /></span>
            {!collapsed && <span>Colleagues</span>}
          </button>
        </nav>

        <button
          className="sidebar-toggle"
          onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <LuChevronLeft style={{ transform: 'rotate(180deg)' }} /> : <LuChevronLeft />}
        </button>
      </aside>

      {/* Main Content Area */}
      <main className={`main-content ${collapsed ? 'sidebar-is-collapsed' : ''}`} style={{ padding: '24px', minHeight: '100vh', background: '#f8fafc' }}>
        {/* Top Header Row with Sign Out button */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '16px', marginBottom: '24px', borderBottom: '1px solid #e2e8f0' }}>
          <div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a', fontFamily: 'var(--font-heading)' }}>
              Member Control Panel
            </h2>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              Welcome back, <strong>{currentMember?.name}</strong>
            </span>
          </div>
          <button
            onClick={handleLogout}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              background: '#ffffff',
              color: '#64748b',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
              boxShadow: 'var(--shadow-sm)',
              transition: 'all 0.2s'
            }}
          >
            <LuLogOut /> Sign Out
          </button>
        </div>

        {currentMember && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            
            {/* Hero Section styled with clean white minimalistic layout */}
            <div
              className="profile-hero"
              style={{
                background: '#ffffff',
                color: 'var(--text-primary)',
                borderRadius: '18px',
                border: '1px solid var(--border-subtle)',
                boxShadow: 'var(--shadow-sm)',
                padding: '32px'
              }}
            >
              <div
                className="profile-avatar"
                style={{
                  width: '96px',
                  height: '96px',
                  borderRadius: '50%',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: '#9c1b2f',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '2.2rem'
                }}
              >
                {getInitials(currentMember.name)}
              </div>
              <div className="profile-info">
                <h1 style={{ color: 'var(--text-primary)', fontSize: '1.8rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                  {currentMember.name}
                </h1>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', padding: '2px 10px', borderRadius: '20px', fontWeight: 600 }}>
                    {currentMember.role}
                  </span>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', padding: '2px 10px', borderRadius: '20px', fontWeight: 600 }}>
                    {currentMember.department}
                  </span>
                </div>
                
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', marginTop: '16px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <LuGraduationCap /> {currentMember.year} · {currentMember.faculty}
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <LuCalendarDays /> Joined {formatDate(currentMember.joinDate)}
                  </span>
                </div>
              </div>
            </div>

            {/* Quick Stat Widgets */}
            <div className="stats-grid" style={{ marginBottom: '8px' }}>
              <div className="stat-card" style={{ background: '#ffffff', borderRadius: '14px' }}>
                <div className="stat-card-icon" style={{ background: 'rgba(156, 27, 47, 0.1)', color: '#9c1b2f', borderRadius: '10px' }}><LuFolder /></div>
                <div className="stat-card-info">
                  <span className="stat-card-value">{activeProjectsCount}</span>
                  <span className="stat-card-label">Active Projects</span>
                </div>
              </div>
              <div className="stat-card" style={{ background: '#ffffff', borderRadius: '14px' }}>
                <div className="stat-card-icon" style={{ background: 'rgba(156, 27, 47, 0.1)', color: '#9c1b2f', borderRadius: '10px' }}><LuCheck /></div>
                <div className="stat-card-info">
                  <span className="stat-card-value">{completedProjectsCount}</span>
                  <span className="stat-card-label">Completed</span>
                </div>
              </div>
              <div className="stat-card" style={{ background: '#ffffff', borderRadius: '14px' }}>
                <div className="stat-card-icon" style={{ background: 'rgba(156, 27, 47, 0.1)', color: '#9c1b2f', borderRadius: '10px' }}><LuCalendar /></div>
                <div className="stat-card-info">
                  <span className="stat-card-value">{organizedEvents.length}</span>
                  <span className="stat-card-label">Organized Events</span>
                </div>
              </div>
              <div className="stat-card" style={{ background: '#ffffff', borderRadius: '14px' }}>
                <div className="stat-card-icon" style={{ background: 'rgba(156, 27, 47, 0.1)', color: '#9c1b2f', borderRadius: '10px' }}><LuUsers /></div>
                <div className="stat-card-info">
                  <span className="stat-card-value">{departmentColleagues.length}</span>
                  <span className="stat-card-label">Dept Colleagues</span>
                </div>
              </div>
            </div>

            {/* Tabbed Content Router */}

            {/* TAB: OVERVIEW */}
            {activeTab === 'Overview' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 1fr) 2fr', gap: '24px', alignItems: 'start' }}>
                
                {/* Left Panel: Profile Control details */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                  
                  {/* Biography & C                  {/* Card 1: Biography & General Info */}
                  <div className="profile-section" style={{ background: '#ffffff', borderRadius: '14px', padding: '24px', border: '1px solid #e2e8f0', boxShadow: 'var(--shadow-sm)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                      <h3 className="profile-section-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1rem', fontWeight: 700 }}>
                        <LuUser /> Biography & Contact
                      </h3>
                      <button
                        onClick={handleOpenEdit}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '6px 12px',
                          background: '#f1f5f9',
                          border: '1px solid #e2e8f0',
                          borderRadius: '8px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          color: '#475569',
                          cursor: 'pointer',
                          transition: 'all 0.2s'
                        }}
                      >
                        <LuPencil size={12} /> Edit Profile
                      </button>
                    </div>
                    <p style={{ fontSize: '0.88rem', color: '#475569', lineHeight: '1.6', margin: '0 0 20px' }}>
                      {currentMember.bio || "No biography added yet. Click 'Edit Profile' to add yours."}
                    </p>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', borderTop: '1px solid #f1f5f9', paddingTop: '16px' }}>
                      {currentMember.username && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                          <span style={{ color: '#94a3b8', fontWeight: 500 }}>Username:</span>
                          <span style={{ color: '#475569', fontWeight: 600 }}>{currentMember.username}</span>
                        </div>
                      )}
                      {currentMember.birthDate && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                          <span style={{ color: '#94a3b8', fontWeight: 500 }}>Birth Date:</span>
                          <span style={{ color: '#475569', fontWeight: 600 }}>{currentMember.birthDate}</span>
                        </div>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                        <span style={{ color: '#94a3b8', fontWeight: 500 }}>Email:</span>
                        <span style={{ color: '#475569', fontWeight: 600, wordBreak: 'break-all' }}>{currentMember.email}</span>
                      </div>
                      {currentMember.phone && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                          <span style={{ color: '#94a3b8', fontWeight: 500 }}>Phone:</span>
                          <span style={{ color: '#475569', fontWeight: 600 }}>{currentMember.phone}</span>
                        </div>
                      )}
                      {currentMember.telegram && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                          <span style={{ color: '#94a3b8', fontWeight: 500 }}>Telegram:</span>
                          <span style={{ color: '#475569', fontWeight: 600 }}>{currentMember.telegram.startsWith('@') ? currentMember.telegram : `@${currentMember.telegram}`}</span>
                        </div>
                      )}
                      {currentMember.socialLinks?.linkedin && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                          <span style={{ color: '#94a3b8', fontWeight: 500 }}>LinkedIn:</span>
                          <a href={currentMember.socialLinks.linkedin} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-start)', textDecoration: 'none', fontWeight: 600 }}>Profile</a>
                        </div>
                      )}
                      {currentMember.socialLinks?.instagram && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                          <span style={{ color: '#94a3b8', fontWeight: 500 }}>Instagram:</span>
                          <a href={currentMember.socialLinks.instagram} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-start)', textDecoration: 'none', fontWeight: 600 }}>Profile</a>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card 2: Job Info */}
                  <div className="profile-section" style={{ background: '#ffffff', borderRadius: '14px', padding: '24px', border: '1px solid #e2e8f0', boxShadow: 'var(--shadow-sm)' }}>
                    <h3 className="profile-section-title" style={{ margin: '0 0 16px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1rem', fontWeight: 700 }}>
                      <LuBriefcase /> Job & Location Info
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                        <span style={{ color: '#94a3b8', fontWeight: 500 }}>Role:</span>
                        <span style={{ color: '#475569', fontWeight: 600 }}>{currentMember.role}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                        <span style={{ color: '#94a3b8', fontWeight: 500 }}>Department:</span>
                        <span style={{ color: '#475569', fontWeight: 600 }}>{currentMember.department || 'General'}</span>
                      </div>
                      {currentMember.branch && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                          <span style={{ color: '#94a3b8', fontWeight: 500 }}>Branch:</span>
                          <span style={{ color: '#475569', fontWeight: 600 }}>{currentMember.branch}</span>
                        </div>
                      )}
                      {currentMember.city && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                          <span style={{ color: '#94a3b8', fontWeight: 500 }}>City:</span>
                          <span style={{ color: '#475569', fontWeight: 600 }}>{currentMember.city}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card 3: Academic & Personal Info */}
                  <div className="profile-section" style={{ background: '#ffffff', borderRadius: '14px', padding: '24px', border: '1px solid #e2e8f0', boxShadow: 'var(--shadow-sm)' }}>
                    <h3 className="profile-section-title" style={{ margin: '0 0 16px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1rem', fontWeight: 700 }}>
                      <LuGraduationCap /> Academic & Personal
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '16px' }}>
                      {currentMember.currentSchool && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                          <span style={{ color: '#94a3b8', fontWeight: 500 }}>Current School:</span>
                          <span style={{ color: '#475569', fontWeight: 600, textAlign: 'right' }}>{currentMember.currentSchool}</span>
                        </div>
                      )}
                      {currentMember.dreamUniversity && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                          <span style={{ color: '#94a3b8', fontWeight: 500 }}>Dream University:</span>
                          <span style={{ color: '#475569', fontWeight: 600, textAlign: 'right' }}>{currentMember.dreamUniversity}</span>
                        </div>
                      )}
                      {currentMember.major && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                          <span style={{ color: '#94a3b8', fontWeight: 500 }}>Major / Field:</span>
                          <span style={{ color: '#475569', fontWeight: 600, textAlign: 'right' }}>{currentMember.major}</span>
                        </div>
                      )}
                    </div>

                    {/* Interests tags */}
                    {currentMember.interests && (
                      <div style={{ marginTop: '16px', borderTop: '1px solid #f1f5f9', paddingTop: '16px' }}>
                        <h4 style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: '#94a3b8', letterSpacing: '0.5px', marginBottom: '8px', fontWeight: 700 }}>Interests</h4>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {currentMember.interests.split(',').map((s) => s.trim()).filter(Boolean).map((interest, idx) => (
                            <span key={idx} style={{ background: '#f8fafc', color: '#64748b', border: '1px solid #e2e8f0', padding: '3px 8px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 500 }}>
                              {interest}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Skills tags */}
                    <div style={{ marginTop: '16px', borderTop: '1px solid #f1f5f9', paddingTop: '16px' }}>
                      <h4 style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: '#94a3b8', letterSpacing: '0.5px', marginBottom: '8px', fontWeight: 700 }}>Skills & Expertise</h4>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {currentMember.skills && currentMember.skills.length > 0 ? (
                          currentMember.skills.map((skill, idx) => (
                            <span key={idx} className="skill-tag" style={{ background: 'rgba(156,27,47,0.05)', color: 'var(--accent-start)', border: '1px solid rgba(156,27,47,0.15)', padding: '4px 10px', borderRadius: '8px', fontSize: '0.78rem', fontWeight: 500 }}>
                              {skill}
                            </span>
                          ))
                        ) : (
                          <span style={{ fontSize: '0.82rem', color: '#94a3b8' }}>No skills configured.</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Org hierarchy tree Card */}
                  <div className="profile-section" style={{ background: '#ffffff', borderRadius: '14px', padding: '24px', border: '1px solid #e2e8f0', boxShadow: 'var(--shadow-sm)' }}>
                    <h3 className="profile-section-title" style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1rem', fontWeight: 700 }}>
                      <LuUser /> Organization Tree
                    </h3>
                    {reportsTo && (
                      <div style={{ marginBottom: '16px' }}>
                        <div style={{ fontSize: '0.72rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700, marginBottom: '6px' }}>Manager</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', background: '#f8fafc', padding: '10px 14px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                          <div style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '50%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: '#9c1b2f',
                            color: '#ffffff',
                            fontWeight: 700,
                            fontSize: '0.75rem'
                          }}>
                            {getInitials(reportsTo.name)}
                          </div>
                          <div>
                            <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#0f172a' }}>{reportsTo.name}</div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{reportsTo.role}</div>
                          </div>
                        </div>
                      </div>
                    )}
                    <div>
                      <div style={{ fontSize: '0.72rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700, marginBottom: '6px' }}>
                        Direct Reports ({directReports.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {directReports.map((dr) => (
                          <div key={dr.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', background: '#f8fafc', padding: '10px 14px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                            <div style={{
                              width: '28px',
                              height: '28px',
                              borderRadius: '50%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: '#9c1b2f',
                              color: '#ffffff',
                              fontWeight: 700,
                              fontSize: '0.7rem'
                            }}>
                              {getInitials(dr.name)}
                            </div>
                            <div>
                              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#0f172a' }}>{dr.name}</div>
                              <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{dr.role}</div>
                            </div>
                          </div>
                        ))}
                        {directReports.length === 0 && (
                          <span style={{ fontSize: '0.82rem', color: '#94a3b8', fontStyle: 'italic' }}>None</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Panel: Announcements Feed */}
                <div style={{ background: '#ffffff', borderRadius: '14px', padding: '24px', border: '1px solid #e2e8f0', boxShadow: 'var(--shadow-sm)' }}>
                  <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#0f172a', marginBottom: '18px', display: 'flex', alignItems: 'center', gap: '8px', fontFamily: 'var(--font-heading)' }}>
                    <LuMegaphone style={{ color: '#9c1b2f' }} /> Latest Student Union Team Announcements
                  </h3>
                  
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    {sortedAnnouncements.slice(0, 5).map((ann) => {
                      const isRelevant =
                        (ann.content || '').toLowerCase().includes(currentMember.department.toLowerCase()) ||
                        (ann.title || '').toLowerCase().includes(currentMember.department.toLowerCase());

                      return (
                        <div
                          key={ann.id}
                          style={{
                            border: '1px solid #e2e8f0',
                            borderRadius: '12px',
                            padding: '16px',
                            background: isRelevant ? 'rgba(156,27,47,0.02)' : '#ffffff',
                            borderLeft: isRelevant ? '4px solid #9c1b2f' : '1px solid #e2e8f0',
                            transition: 'all 0.2s'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px', marginBottom: '6px' }}>
                            <h4 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 700, color: '#0f172a' }}>
                              {ann.title}
                            </h4>
                            <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 500 }}>
                              {formatDate(ann.date)}
                            </span>
                          </div>
                          <p style={{ margin: 0, fontSize: '0.82rem', color: '#475569', lineHeight: '1.5', whiteSpace: 'pre-wrap' }}>
                            {ann.content}
                          </p>
                          {ann.author && (
                            <div style={{ marginTop: '8px', fontSize: '0.72rem', color: '#94a3b8', fontWeight: 600 }}>
                              Posted by: {ann.author}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {sortedAnnouncements.length === 0 && (
                      <div style={{ padding: '24px', textAlign: 'center', background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '12px' }}>
                        <span style={{ fontSize: '0.85rem', color: '#64748b' }}>No announcements published.</span>
                      </div>
                    )}
                  </div>
                </div>

              </div>
            )}

            {/* TAB: PROJECTS & TASKS */}
            {activeTab === 'Projects & Tasks' && (
              <div style={{ background: '#ffffff', borderRadius: '14px', padding: '24px', border: '1px solid #e2e8f0', boxShadow: 'var(--shadow-sm)' }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 750, color: '#0f172a', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px', fontFamily: 'var(--font-heading)' }}>
                  <LuKanban style={{ color: '#9c1b2f' }} /> Projects Workspace & Checklists ({assignedProjects.length})
                </h3>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                  {assignedProjects.map((p) => {
                    const statusConfig = {
                      todo: { bg: '#f1f5f9', color: '#64748b', label: 'To Do' },
                      'in-progress': { bg: 'rgba(156, 27, 47, 0.08)', color: '#9c1b2f', label: 'In Progress' },
                      review: { bg: 'rgba(156, 27, 47, 0.15)', color: '#9c1b2f', label: 'In Review' },
                      done: { bg: '#9c1b2f', color: '#ffffff', label: 'Completed' }
                    };
                    const badge = statusConfig[p.status] || { bg: '#f1f5f9', color: '#475569', label: p.status };
                    const projectSubtasks = p.subtasks || [];
                    const completedSubtasks = projectSubtasks.filter(s => s.done);

                    return (
                      <div key={p.id} style={{ border: '1px solid #e2e8f0', borderRadius: '14px', padding: '24px', background: '#ffffff', boxShadow: 'var(--shadow-sm)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '8px' }}>
                          <div>
                            <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>{p.title}</h4>
                            <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>{p.description}</p>
                          </div>
                          <span style={{ fontSize: '0.72rem', fontWeight: 700, background: badge.bg, color: badge.color, padding: '4px 10px', borderRadius: '20px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                            {badge.label}
                          </span>
                        </div>

                        <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginBottom: '16px', display: 'flex', gap: '16px' }}>
                          <span>Due Date: <strong>{formatDate(p.dueDate)}</strong></span>
                          {projectSubtasks.length > 0 && (
                            <span>Checklist: <strong>{completedSubtasks.length}/{projectSubtasks.length} Done</strong></span>
                          )}
                        </div>

                        {/* Interactive Project Controls */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginTop: '16px', paddingTop: '16px', borderTop: '1px solid #f1f5f9' }}>
                          
                          {/* Manual Progress Slider */}
                          <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                                Progress Percentage: <strong>{p.progress}%</strong>
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              {projectSubtasks.length > 0 ? (
                                <div style={{ fontSize: '0.8rem', color: '#64748b', fontStyle: 'italic', padding: '6px 0' }}>
                                  Progress auto-calculated from checklist items
                                </div>
                              ) : (
                                <input
                                  type="range"
                                  min="0"
                                  max="100"
                                  value={p.progress || 0}
                                  onChange={(e) => handleProjectProgressChange(p, e.target.value)}
                                  style={{ flex: 1, cursor: 'pointer', accentColor: '#9c1b2f' }}
                                />
                              )}
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '4px' }}>
                              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>Status:</span>
                              <select
                                value={p.status}
                                onChange={(e) => handleProjectStatusChange(p, e.target.value)}
                                style={{
                                  padding: '4px 8px',
                                  borderRadius: '6px',
                                  border: '1px solid #cbd5e1',
                                  background: '#ffffff',
                                  fontSize: '0.8rem',
                                  color: '#0f172a',
                                  outline: 'none',
                                  cursor: 'pointer'
                                }}
                              >
                                <option value="todo">To Do</option>
                                <option value="in-progress">In Progress</option>
                                <option value="review">In Review</option>
                                <option value="done">Completed</option>
                              </select>
                            </div>
                          </div>

                          {/* Subtask Checklist Section */}
                          <div style={{ border: '1px solid #e2e8f0', padding: '16px', borderRadius: '10px', background: '#ffffff', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <LuListTodo style={{ color: '#9c1b2f' }} /> Project Checklist
                            </div>

                            {/* Subtask list */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxH: '120px', overflowY: 'auto' }}>
                              {projectSubtasks.map((st) => (
                                <div key={st.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                                  <button
                                    onClick={() => handleToggleSubtask(p, st.id)}
                                    style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, textAlign: 'left', cursor: 'pointer' }}
                                  >
                                    <span style={{
                                      color: st.done ? '#9c1b2f' : '#94a3b8',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      width: '16px',
                                      height: '16px',
                                      border: st.done ? '1px solid #9c1b2f' : '1px solid #cbd5e1',
                                      borderRadius: '4px',
                                      background: st.done ? 'rgba(156, 27, 47, 0.08)' : 'transparent',
                                      padding: '1px'
                                    }}>
                                      {st.done ? <LuCheck size={12} style={{ color: '#9c1b2f' }} /> : null}
                                    </span>
                                    <span style={{ fontSize: '0.8rem', color: st.done ? '#94a3b8' : '#334155', textDecoration: st.done ? 'line-through' : 'none' }}>
                                      {st.text}
                                    </span>
                                  </button>
                                  <button
                                    onClick={() => handleDeleteSubtask(p, st.id)}
                                    style={{ color: '#94a3b8', cursor: 'pointer' }}
                                    className="icon-hover"
                                    title="Delete subtask"
                                  >
                                    <LuTrash2 size={13} />
                                  </button>
                                </div>
                              ))}

                              {projectSubtasks.length === 0 && (
                                <div style={{ fontSize: '0.78rem', color: '#94a3b8', fontStyle: 'italic', padding: '8px 0' }}>
                                  No subtasks created yet. Add your first task below!
                                </div>
                              )}
                            </div>

                            {/* Add subtask form */}
                            <form onSubmit={(e) => handleAddSubtask(p, e)} style={{ display: 'flex', gap: '6px', marginTop: 'auto', paddingTop: '8px' }}>
                              <input
                                type="text"
                                placeholder="Add checklist item..."
                                value={newSubtaskTexts[p.id] || ''}
                                onChange={(e) => setNewSubtaskTexts(prev => ({ ...prev, [p.id]: e.target.value }))}
                                style={{
                                  flex: 1,
                                  padding: '6px 10px',
                                  borderRadius: '6px',
                                  border: '1px solid #cbd5e1',
                                  fontSize: '0.78rem',
                                  color: '#0f172a'
                                }}
                              />
                              <button
                                type="submit"
                                style={{
                                  background: 'var(--accent-start)',
                                  color: '#ffffff',
                                  borderRadius: '6px',
                                  padding: '6px 10px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer'
                                }}
                              >
                                <LuPlus size={14} />
                              </button>
                            </form>
                          </div>

                        </div>
                      </div>
                    );
                  })}

                  {assignedProjects.length === 0 && (
                    <div style={{ padding: '48px', textAlign: 'center', background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '12px' }}>
                      <span style={{ fontSize: '0.9rem', color: '#64748b' }}>No projects are currently assigned to you.</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB: MY EVENTS */}
            {activeTab === 'My Events' && (
              <div style={{ background: '#ffffff', borderRadius: '14px', padding: '24px', border: '1px solid #e2e8f0', boxShadow: 'var(--shadow-sm)' }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 750, color: '#0f172a', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px', fontFamily: 'var(--font-heading)' }}>
                  <LuCalendarDays style={{ color: '#9c1b2f' }} /> Events Organized By You ({organizedEvents.length})
                </h3>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '20px' }}>
                  {organizedEvents.map((evt) => (
                    <div
                      key={evt.id}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: '12px',
                        padding: '18px',
                        background: '#ffffff',
                        boxShadow: 'var(--shadow-sm)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between'
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                          <span style={{ fontSize: '0.7rem', fontWeight: 700, background: '#f1f5f9', border: '1px solid #cbd5e1', color: '#475569', padding: '2px 8px', borderRadius: '4px', textTransform: 'uppercase' }}>
                            {evt.category}
                          </span>
                        </div>
                        <h4 style={{ margin: '0 0 6px', fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>{evt.title}</h4>
                        <p style={{ margin: '0 0 8px', fontSize: '0.8rem', color: '#64748b' }}>{evt.description}</p>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', borderTop: '1px solid #f1f5f9', paddingTop: '10px', marginTop: '12px', fontSize: '0.75rem', color: '#64748b' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><LuMapPin style={{ color: '#9c1b2f' }} /> Location: <strong>{evt.location}</strong></span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><LuCalendar style={{ color: '#9c1b2f' }} /> Date: <strong>{formatDate(evt.date)}</strong></span>
                        {evt.time && <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><LuClock style={{ color: '#9c1b2f' }} /> Time: <strong>{evt.time}</strong></span>}
                      </div>
                    </div>
                  ))}

                  {organizedEvents.length === 0 && (
                    <div style={{ gridColumn: '1 / -1', padding: '48px', textAlign: 'center', background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '12px' }}>
                      <span style={{ fontSize: '0.9rem', color: '#64748b' }}>You are not currently set as organizer for any events.</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB: DEPARTMENT DIRECTORY */}
            {activeTab === 'Department Directory' && (
              <div style={{ background: '#ffffff', borderRadius: '14px', padding: '24px', border: '1px solid #e2e8f0', boxShadow: 'var(--shadow-sm)' }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 750, color: '#0f172a', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px', fontFamily: 'var(--font-heading)' }}>
                  <LuUsers style={{ color: '#8b5cf6' }} /> Colleagues in {currentMember.department} ({departmentColleagues.length})
                </h3>
                <p style={{ fontSize: '0.8rem', color: '#64748b', marginBottom: '20px' }}>
                  Connect and collaborate with other members of your department.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '20px' }}>
                  {departmentColleagues.map((colleague) => (
                    <div
                      key={colleague.id}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: '12px',
                        padding: '20px',
                        background: '#ffffff',
                        boxShadow: 'var(--shadow-sm)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
                        <div style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '50%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: '#9c1b2f',
                          color: '#ffffff',
                          fontWeight: 700,
                          fontSize: '0.9rem'
                        }}>
                          {getInitials(colleague.name)}
                        </div>
                        <div>
                          <h4 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 700, color: '#0f172a' }}>{colleague.name}</h4>
                          <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 500 }}>{colleague.role}</span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.8rem', color: '#475569', marginBottom: '14px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <LuMail size={13} style={{ color: '#94a3b8' }} />
                          <a href={`mailto:${colleague.email}`} style={{ color: '#0f172a', textDecoration: 'none' }}>{colleague.email}</a>
                        </div>
                        {colleague.phone && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <LuPhone size={13} style={{ color: '#94a3b8' }} />
                            <span>{colleague.phone}</span>
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                        {colleague.skills?.slice(0, 3).map((sk) => (
                          <span key={sk} style={{ fontSize: '0.7rem', background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', padding: '2px 6px', borderRadius: '4px', fontWeight: 500 }}>
                            {sk}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}

                  {departmentColleagues.length === 0 && (
                    <div style={{ gridColumn: '1 / -1', padding: '48px', textAlign: 'center', background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '12px' }}>
                      <span style={{ fontSize: '0.9rem', color: '#64748b' }}>No other colleagues in this department.</span>
                    </div>
                  )}
                </div>
              </div>
            )}

          </div>
        )}
      </main>

      {/* Edit Profile Modal */}
      <Modal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title="Edit Profile Information"
      >
        <div className="modal-body" style={{ maxHeight: '70vh', overflowY: 'auto', paddingRight: '6px' }}>
          {/* Section: General Info */}
          <h4 style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: '#64748b', borderBottom: '1px solid #e2e8f0', paddingBottom: '6px', margin: '0 0 12px', fontWeight: 700, letterSpacing: '0.5px' }}>General Information</h4>
          <div className="form-row">
            <div className="form-group">
              <label>Phone Number</label>
              <input
                className="form-input"
                value={editForm.phone || ''}
                onChange={(e) => handleFormChange('phone', e.target.value)}
                placeholder="+44 7700 ..."
              />
            </div>
            <div className="form-group">
              <label>Birth Date</label>
              <input
                className="form-input"
                type="date"
                value={editForm.birthDate || ''}
                onChange={(e) => handleFormChange('birthDate', e.target.value)}
              />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Telegram Username</label>
              <input
                className="form-input"
                value={editForm.telegram || ''}
                onChange={(e) => handleFormChange('telegram', e.target.value)}
                placeholder="@username"
              />
            </div>
            <div className="form-group" style={{ display: 'flex', gap: '8px', flex: 1 }}>
              <div style={{ flex: 1 }}>
                <label>LinkedIn Link</label>
                <input
                  className="form-input"
                  value={editForm.linkedin || ''}
                  onChange={(e) => handleFormChange('linkedin', e.target.value)}
                  placeholder="https://linkedin.com/in/..."
                />
              </div>
              <div style={{ flex: 1 }}>
                <label>Instagram Link</label>
                <input
                  className="form-input"
                  value={editForm.instagram || ''}
                  onChange={(e) => handleFormChange('instagram', e.target.value)}
                  placeholder="https://instagram.com/..."
                />
              </div>
            </div>
          </div>

          {/* Section: Job Info */}
          <h4 style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: '#64748b', borderBottom: '1px solid #e2e8f0', paddingBottom: '6px', margin: '16px 0 12px', fontWeight: 700, letterSpacing: '0.5px' }}>Job & Location Information</h4>
          <div className="form-row">
            <div className="form-group">
              <label>City</label>
              <input
                className="form-input"
                value={editForm.city || ''}
                onChange={(e) => handleFormChange('city', e.target.value)}
                placeholder="e.g. Tashkent"
              />
            </div>
            <div className="form-group">
              <label>Branch</label>
              <input
                className="form-input"
                value={editForm.branch || ''}
                onChange={(e) => handleFormChange('branch', e.target.value)}
                placeholder="e.g. Main Campus"
              />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Academic Year</label>
              <select
                className="form-select"
                value={editForm.year || ''}
                onChange={(e) => handleFormChange('year', e.target.value)}
              >
                <option value="">Select year</option>
                <option value="1st Year">1st Year</option>
                <option value="2nd Year">2nd Year</option>
                <option value="3rd Year">3rd Year</option>
                <option value="4th Year">4th Year</option>
              </select>
            </div>
            <div className="form-group">
              <label>Faculty</label>
              <input
                className="form-input"
                value={editForm.faculty || ''}
                onChange={(e) => handleFormChange('faculty', e.target.value)}
                placeholder="e.g. Computer Science"
              />
            </div>
          </div>

          {/* Section: Personal Info */}
          <h4 style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: '#64748b', borderBottom: '1px solid #e2e8f0', paddingBottom: '6px', margin: '16px 0 12px', fontWeight: 700, letterSpacing: '0.5px' }}>Academic & Personal Background</h4>
          <div className="form-row">
            <div className="form-group">
              <label>Current School</label>
              <input
                className="form-input"
                value={editForm.currentSchool || ''}
                onChange={(e) => handleFormChange('currentSchool', e.target.value)}
                placeholder="High school or college"
              />
            </div>
            <div className="form-group">
              <label>Dream University</label>
              <input
                className="form-input"
                value={editForm.dreamUniversity || ''}
                onChange={(e) => handleFormChange('dreamUniversity', e.target.value)}
                placeholder="Target higher education"
              />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Major / Field of Study</label>
              <input
                className="form-input"
                value={editForm.major || ''}
                onChange={(e) => handleFormChange('major', e.target.value)}
                placeholder="e.g. Economics"
              />
            </div>
            <div className="form-group">
              <label>Interests (comma-separated)</label>
              <input
                className="form-input"
                value={editForm.interests || ''}
                onChange={(e) => handleFormChange('interests', e.target.value)}
                placeholder="e.g. Coding, Football"
              />
            </div>
          </div>

          <div className="form-group">
            <label>Skills & Expertise (separated by comma)</label>
            <input
              className="form-input"
              value={editForm.skills || ''}
              onChange={(e) => handleFormChange('skills', e.target.value)}
              placeholder="React, Event Planning, Marketing"
            />
          </div>

          <div className="form-group">
            <label>Biography</label>
            <textarea
              className="form-textarea"
              value={editForm.bio || ''}
              onChange={(e) => handleFormChange('bio', e.target.value)}
              placeholder="Tell other members about yourself..."
              rows={3}
            />
          </div>

          <div className="form-actions" style={{ position: 'sticky', bottom: 0, background: '#ffffff', paddingTop: '12px', marginTop: '12px', borderTop: '1px solid #e2e8f0' }}>
            <button className="btn-secondary" onClick={() => setEditModalOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={handleSaveProfile}>Save Changes</button>
          </div>
        </div>
      </Modal>

      {/* Toast Notification Banner */}
      {toast && (
        <div style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          background: '#0f172a',
          color: '#ffffff',
          padding: '12px 24px',
          borderRadius: '10px',
          boxShadow: 'var(--shadow-lg)',
          fontSize: '0.85rem',
          fontWeight: 600,
          zIndex: 1000,
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          animation: 'fadeInUp 0.25s ease'
        }}>
          <LuCheck style={{ color: '#10b981' }} />
          {toast}
        </div>
      )}
    </div>
  );
}
