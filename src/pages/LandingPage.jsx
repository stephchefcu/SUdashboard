import { useState, useMemo, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  LuMegaphone,
  LuCalendarDays,
  LuMapPin,
  LuLock,
  LuChevronDown,
  LuChevronRight,
  LuClock,
  LuUser,
  LuUsers,
  LuSend,
  LuSearch,

  LuMail,
  LuKanban,
  LuAward,
  LuMessageSquare,
  LuCircleCheck
} from 'react-icons/lu';
import Modal from '../components/Modal';
import { useData } from '../context/DataContext';

const getInitials = (name) => {
  if (!name) return '??';
  const clean = name.trim();
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

export default function LandingPage() {
  const {
    announcements = [],
    events = [],
    members = [],
    projects = [],
    departments = [],
    saveSuggestion,
    saveApplication
  } = useData();

  // Selected event modal
  const [selectedEvent, setSelectedEvent] = useState(null);
  
  // Sign up modal state
  const [signUpModalOpen, setSignUpModalOpen] = useState(false);
  const [signUpForm, setSignUpForm] = useState({ name: '', email: '', department: 'Events', reason: '' });
  const [signUpSubmitted, setSignUpSubmitted] = useState(false);

  // Search & filter states
  const [announcementSearch, setAnnouncementSearch] = useState('');
  const [eventSearch, setEventSearch] = useState('');
  const [activeEventCategory, setActiveEventCategory] = useState('All');
  const [activeTeamDept, setActiveTeamDept] = useState('All');

  // Suggestion box state
  const [suggestionForm, setSuggestionForm] = useState({ name: '', email: '', topic: 'General', message: '' });
  const [suggestionStatus, setSuggestionStatus] = useState({ submitted: false, success: false });

  // Navigation menu state
  const [menuOpen, setMenuOpen] = useState(false);

  // Client IP tracking state
  const [clientIp, setClientIp] = useState('Unknown');

  useEffect(() => {
    fetch('https://api.ipify.org?format=json')
      .then((res) => res.json())
      .then((data) => setClientIp(data.ip || 'Unknown'))
      .catch((err) => console.warn('Error fetching client IP:', err));
  }, []);

  // --- Real-time statistics counters derived from db context ---
  const dynamicStats = useMemo(() => {
    const activeProjectsCount = projects.filter(p => p && p.status !== 'done').length;
    const upcomingEventsCount = events.filter(e => e && e.date && new Date(e.date) >= new Date()).length;
    return {
      totalReps: members.length,
      activeProjects: activeProjectsCount,
      upcomingEvents: upcomingEventsCount,
      announcementsCount: announcements.length
    };
  }, [members, projects, events, announcements]);

  // --- Pinned first, then sorted announcements with keyword search ---
  const filteredAndSortedAnnouncements = useMemo(() => {
    const searchLower = announcementSearch.toLowerCase().trim();
    
    // Filter
    let list = announcements;
    if (searchLower) {
      list = announcements.filter(
        a => 
          (a.title && a.title.toLowerCase().includes(searchLower)) ||
          (a.content && a.content.toLowerCase().includes(searchLower)) ||
          (a.author && a.author.toLowerCase().includes(searchLower))
      );
    }

    // Sort: Pinned first, then date newest first
    return [...list].sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return new Date(b.date) - new Date(a.date);
    });
  }, [announcements, announcementSearch]);

  // --- Unique Event Categories dynamically gathered from events db ---
  const eventCategories = useMemo(() => {
    const list = events.map(e => e.category).filter(Boolean);
    return ['All', ...Array.from(new Set(list))];
  }, [events]);

  // --- Events filtered by category and search keyword ---
  const filteredEvents = useMemo(() => {
    const searchLower = eventSearch.toLowerCase().trim();
    return events.filter(e => {
      const matchesCategory = activeEventCategory === 'All' || e.category === activeEventCategory;
      const matchesSearch = !searchLower || 
        (e.title && e.title.toLowerCase().includes(searchLower)) ||
        (e.location && e.location.toLowerCase().includes(searchLower)) ||
        (e.description && e.description.toLowerCase().includes(searchLower));
      return matchesCategory && matchesSearch;
    });
  }, [events, activeEventCategory, eventSearch]);

  // --- Team departments list dynamically gathered ---
  const teamDepartmentsList = useMemo(() => {
    const list = departments.map(d => d.name).filter(Boolean);
    return ['All', ...list];
  }, [departments]);

  // --- Public Team Members list filtered by department ---
  const filteredTeamMembers = useMemo(() => {
    return members.filter(m => {
      return activeTeamDept === 'All' || m.department === activeTeamDept;
    });
  }, [members, activeTeamDept]);

  // --- Public active projects list ---
  const activeInitiatives = useMemo(() => {
    return projects
      .filter(p => p && p.status !== 'done')
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 3); // show top 3 active initiatives
  }, [projects]);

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

  const getCalendarDateParts = (dateStr) => {
    if (!dateStr) return { month: 'SU', day: '--' };
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return { month: 'SU', day: '--' };
    const month = d.toLocaleDateString('en-GB', { month: 'short' }).toUpperCase();
    const day = d.getDate();
    return { month, day };
  };

  const getOrganizerName = (organizerId) => {
    const found = members.find((m) => m.id === organizerId);
    return found ? found.name : 'Student Union Organiser';
  };

  const getReadingTime = (text) => {
    if (!text) return '1 min read';
    const words = text.trim().split(/\s+/).length;
    const minutes = Math.ceil(words / 150); // average 150 words/min
    return `${minutes} min read`;
  };

  const handleSignUpSubmit = (e) => {
    e.preventDefault();
    if (!signUpForm.name.trim() || !signUpForm.email.trim()) return;
    setSignUpSubmitted(true);
    
    const newApplication = {
      id: `app-${Date.now()}`,
      name: signUpForm.name.trim(),
      email: signUpForm.email.trim(),
      department: signUpForm.department || 'Events',
      reason: signUpForm.reason.trim() || 'No reason provided',
      status: 'pending',
      createdAt: new Date().toISOString(),
      ip: clientIp
    };

    setTimeout(() => {
      if (saveApplication) saveApplication(newApplication);
      setSignUpModalOpen(false);
      setSignUpForm({ name: '', email: '', department: 'Events', reason: '' });
      setSignUpSubmitted(false);
      alert('Application Submitted! The Student Union Team administration will review your application details.');
    }, 1200);
  };

  const handleSuggestionSubmit = (e) => {
    e.preventDefault();
    if (!suggestionForm.message.trim()) return;
    setSuggestionStatus({ submitted: true, success: false });
    
    const newSuggestion = {
      id: `sug-${Date.now()}`,
      name: suggestionForm.name.trim() || 'Anonymous Student',
      email: suggestionForm.email.trim() || 'No email provided',
      topic: suggestionForm.topic || 'General',
      message: suggestionForm.message.trim(),
      date: new Date().toISOString(),
      ip: clientIp
    };

    setTimeout(async () => {
      try {
        await saveSuggestion(newSuggestion);
        setSuggestionStatus({ submitted: false, success: true });
        setSuggestionForm({ name: '', email: '', topic: 'General', message: '' });
        
        // Auto reset success message after 5 seconds
        setTimeout(() => {
          setSuggestionStatus(prev => ({ ...prev, success: false }));
        }, 5000);
      } catch (err) {
        console.error('Error saving suggestion:', err);
        setSuggestionStatus({ submitted: false, success: false });
        alert('Error sending suggestion. Please try again.');
      }
    }, 1000);
  };

  const priorityColors = {
    urgent: '#9c1b2f',
    high: '#b81d33',
    medium: '#ef4444',
    low: '#94a3b8',
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontFamily: 'var(--font-body)' }}>
      
      {/* Eccentric Sticky Header Navigation */}
      <header className="glass-nav" style={{ padding: '14px 24px', display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center' }}>
        {/* Left Section: Navigation tabs */}
        <nav style={{ display: 'flex', gap: '20px', alignItems: 'center', justifyContent: 'flex-start' }}>
          <a href="#announcements" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '0.88rem', fontWeight: 600, letterSpacing: '0.01em' }}>
            Announcements
          </a>
          <a href="#events" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '0.88rem', fontWeight: 600, letterSpacing: '0.01em' }}>
            Events
          </a>
          <a href="#initiatives" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '0.88rem', fontWeight: 600, letterSpacing: '0.01em' }}>
            Initiatives
          </a>
          <a href="#team" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '0.88rem', fontWeight: 600, letterSpacing: '0.01em' }}>
            Team
          </a>
        </nav>

        {/* Center Section: Logo + Brand Name */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          fontFamily: 'var(--font-heading)',
          fontSize: '1.25rem',
          fontWeight: 800,
          color: '#9c1b2f',
          letterSpacing: '-0.02em',
          cursor: 'pointer',
          justifyContent: 'center'
        }} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <img src="/logo.png" alt="Logo" style={{ width: '32px', height: '32px', borderRadius: '6px', boxShadow: '0 2px 8px rgba(156,27,47,0.2)' }} />
          <span>Student Union Team</span>
        </div>

        {/* Right Section: Sign In dropdown + Sign Up button */}
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', justifyContent: 'flex-end' }}>
          {/* Sign In Dropdown */}
          <div style={{ position: 'relative' }}>
            <button
              onClick={() => setMenuOpen(!menuOpen)}
              style={{
                background: 'transparent',
                color: 'var(--text-secondary)',
                border: 'none',
                padding: '8px 12px',
                fontSize: '0.88rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              Sign In <LuChevronDown size={12} />
            </button>

            {menuOpen && (
              <>
                {/* Overlay to close menu */}
                <div onClick={() => setMenuOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 60 }} />
                
                <div style={{
                  position: 'absolute',
                  top: 'calc(100% + 8px)',
                  right: 0,
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  boxShadow: 'var(--shadow-lg)',
                  padding: '8px',
                  width: '180px',
                  zIndex: 70,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px'
                }}>
                  <Link
                    to="/members"
                    onClick={() => setMenuOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 12px',
                      color: '#334155',
                      textDecoration: 'none',
                      fontSize: '0.82rem',
                      borderRadius: '6px',
                      fontWeight: 500
                    }}
                    className="dropdown-item"
                  >
                    <LuUsers size={14} /> Member Control
                  </Link>
                  <Link
                    to="/admin"
                    onClick={() => setMenuOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 12px',
                      color: '#334155',
                      textDecoration: 'none',
                      fontSize: '0.82rem',
                      borderRadius: '6px',
                      fontWeight: 500
                    }}
                    className="dropdown-item"
                  >
                    <LuLock size={14} /> Admin Portal
                  </Link>
                </div>
              </>
            )}
          </div>

          {/* Sign Up Button */}
          <button
            onClick={() => setSignUpModalOpen(true)}
            style={{
              background: '#9c1b2f',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              padding: '8px 16px',
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(156,27,47,0.15)'
            }}
          >
            Sign Up
          </button>
        </div>
      </header>

      {/* Hero Welcome Banner */}
      <section className="hero-mesh-bg" style={{ color: 'var(--text-primary)', padding: '80px 24px 100px', textAlign: 'center' }}>
        <div style={{ maxWidth: '800px', margin: '0 auto' }}>
          <h1 style={{
            fontFamily: 'var(--font-heading)',
            fontSize: '3rem',
            fontWeight: 800,
            marginBottom: '16px',
            letterSpacing: '-0.04em',
            lineHeight: 1.1,
            color: '#0f172a'
          }}>
            Your Voice, Your Campus Life
          </h1>
          <p style={{
            fontSize: '1.15rem',
            color: 'var(--text-secondary)',
            maxWidth: '600px',
            margin: '0 auto 40px',
            lineHeight: 1.6
          }}>
            Welcome to the Student Union student page. Stay informed on important announcements, discover campus activities, and see upcoming events.
          </p>
          
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <a href="#announcements" style={{
              background: '#9c1b2f',
              color: '#ffffff',
              textDecoration: 'none',
              padding: '12px 24px',
              borderRadius: '8px',
              fontWeight: 600,
              fontSize: '0.9rem'
            }}>
              View Announcements
            </a>
            <a href="#events" style={{
              background: 'transparent',
              color: '#9c1b2f',
              border: '1px solid #9c1b2f',
              textDecoration: 'none',
              padding: '12px 24px',
              borderRadius: '8px',
              fontWeight: 600,
              fontSize: '0.9rem'
            }}>
              Explore Events
            </a>
            <a href="#feedback" style={{
              background: 'transparent',
              color: '#9c1b2f',
              border: '1px solid #9c1b2f',
              textDecoration: 'none',
              padding: '12px 24px',
              borderRadius: '8px',
              fontWeight: 600,
              fontSize: '0.9rem'
            }}>
              Submit Suggestion
            </a>
          </div>
        </div>
      </section>

      {/* Dynamic Statistics Bar (Overlapping Hero) */}
      <section style={{ maxWidth: '1000px', margin: '-40px auto 60px', padding: '0 24px', position: 'relative', zIndex: 10 }}>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '20px'
        }}>
          <div className="hero-stat-card">
            <span style={{ fontSize: '1.8rem', fontWeight: 800, color: '#9c1b2f', fontFamily: 'var(--font-heading)' }}>
              {dynamicStats.upcomingEvents}
            </span>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, marginTop: '4px' }}>
              Upcoming Events
            </span>
          </div>

          <div className="hero-stat-card">
            <span style={{ fontSize: '1.8rem', fontWeight: 800, color: '#9c1b2f', fontFamily: 'var(--font-heading)' }}>
              {dynamicStats.activeProjects}
            </span>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, marginTop: '4px' }}>
              Active Initiatives
            </span>
          </div>

          <div className="hero-stat-card">
            <span style={{ fontSize: '1.8rem', fontWeight: 800, color: '#9c1b2f', fontFamily: 'var(--font-heading)' }}>
              {dynamicStats.totalReps}
            </span>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, marginTop: '4px' }}>
              Student Officers
            </span>
          </div>

          <div className="hero-stat-card">
            <span style={{ fontSize: '1.8rem', fontWeight: 800, color: '#9c1b2f', fontFamily: 'var(--font-heading)' }}>
              {dynamicStats.announcementsCount}
            </span>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, marginTop: '4px' }}>
              Bulletins Posted
            </span>
          </div>
        </div>
      </section>

      {/* Main Content Area */}
      <main style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 24px 80px' }}>
        
        {/* 1. Announcements Timeline Section */}
        <section id="announcements" style={{ marginBottom: '80px', scrollMarginTop: '80px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginBottom: '32px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: 'rgba(156, 27, 47, 0.1)', color: '#9c1b2f', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem' }}>
                <LuMegaphone />
              </div>
              <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.65rem', fontWeight: 700, margin: 0 }}>
                Latest Announcements
              </h2>
            </div>

            {/* Keyword Search */}
            <div className="search-wrapper">
              <LuSearch />
              <input
                type="text"
                placeholder="Search announcements..."
                value={announcementSearch}
                onChange={(e) => setAnnouncementSearch(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {filteredAndSortedAnnouncements.map((a) => (
              <div key={a.id} className="premium-card timeline-card">
                <div className="timeline-dot" />
                
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)' }}>{a.title}</h3>
                    {a.pinned && (
                      <span className="pinned-badge-ribbon">
                        PINNED
                      </span>
                    )}
                  </div>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <LuClock size={12} /> {getReadingTime(a.content)}
                    </span>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                      {formatDate(a.date)}
                    </span>
                  </div>
                </div>
                
                <p style={{ margin: 0, fontSize: '0.9rem', color: '#334155', lineHeight: '1.6', whiteSpace: 'pre-wrap' }}>
                  {a.content}
                </p>
                
                {a.author && (
                  <div style={{ marginTop: '14px', fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                    Posted by: <strong style={{ color: 'var(--text-secondary)' }}>{a.author}</strong>
                  </div>
                )}
              </div>
            ))}

            {filteredAndSortedAnnouncements.length === 0 && (
              <div style={{ padding: '48px', textAlign: 'center', background: '#ffffff', border: '1px dashed #cbd5e1', borderRadius: '12px' }}>
                <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.9rem' }}>No announcements found matching the criteria.</p>
              </div>
            )}
          </div>
        </section>

        {/* 2. Events List Grid Section */}
        <section id="events" style={{ marginBottom: '80px', scrollMarginTop: '80px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginBottom: '32px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: 'rgba(156, 27, 47, 0.1)', color: '#9c1b2f', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem' }}>
                <LuCalendarDays />
              </div>
              <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.65rem', fontWeight: 700, margin: 0 }}>
                Upcoming Campus Events
              </h2>
            </div>

            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
              {/* Event search */}
              <div className="search-wrapper" style={{ minWidth: '200px' }}>
                <LuSearch />
                <input
                  type="text"
                  placeholder="Search events..."
                  value={eventSearch}
                  onChange={(e) => setEventSearch(e.target.value)}
                />
              </div>

              {/* Event category filter tabs */}
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', background: '#f1f5f9', padding: '4px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                {eventCategories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setActiveEventCategory(cat)}
                    style={{
                      borderRadius: '6px',
                      padding: '6px 12px',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      background: activeEventCategory === cat ? '#ffffff' : 'transparent',
                      color: activeEventCategory === cat ? '#9c1b2f' : '#64748b',
                      boxShadow: activeEventCategory === cat ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
            gap: '24px'
          }}>
            {filteredEvents.map((e) => {
              const { month, day } = getCalendarDateParts(e.date);
              return (
                <div
                  key={e.id}
                  className="premium-card"
                  style={{ cursor: 'pointer' }}
                  onClick={() => setSelectedEvent(e)}
                >
                  <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start', marginBottom: '16px' }}>
                    {/* Calendar Badge */}
                    <div className="calendar-sheet">
                      <div className="calendar-sheet-month">{month}</div>
                      <div className="calendar-sheet-day">{day}</div>
                    </div>

                    <div style={{ flex: 1 }}>
                      <span style={{
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        background: '#f1f5f9',
                        border: '1px solid #cbd5e1',
                        color: '#475569',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        textTransform: 'uppercase',
                        display: 'inline-block',
                        marginBottom: '6px'
                      }}>
                        {e.category}
                      </span>
                      <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.3 }}>{e.title}</h3>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px', fontSize: '0.82rem', color: '#64748b' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <LuMapPin size={13} />
                      <span>{e.location}</span>
                    </div>
                    {e.time && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <LuClock size={13} />
                        <span>{e.time}</span>
                      </div>
                    )}
                  </div>

                  <p style={{ margin: '0 0 auto', fontSize: '0.85rem', color: '#475569', lineHeight: '1.5', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {e.description}
                  </p>
                  
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color: '#9c1b2f',
                    marginTop: '18px',
                    borderTop: '1px solid #f1f5f9',
                    paddingTop: '12px'
                  }}>
                    View Details & Organiser <LuChevronRight size={12} />
                  </div>
                </div>
              );
            })}

            {filteredEvents.length === 0 && (
              <div style={{ gridColumn: '1 / -1', padding: '48px', textAlign: 'center', background: '#ffffff', border: '1px dashed #cbd5e1', borderRadius: '12px' }}>
                <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.9rem' }}>No events scheduled under this filter category.</p>
              </div>
            )}
          </div>
        </section>

        {/* 3. Ongoing Initiatives (Projects) Section */}
        <section id="initiatives" style={{ marginBottom: '80px', scrollMarginTop: '80px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '32px' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: 'rgba(156, 27, 47, 0.1)', color: '#9c1b2f', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem' }}>
              <LuKanban />
            </div>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.65rem', fontWeight: 700, margin: 0 }}>
              Ongoing Student Union Initiatives
            </h2>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
            gap: '24px'
          }}>
            {activeInitiatives.map((p) => {
              const statusStr = p.status ? p.status.replace('-', ' ') : 'todo';
              const badgeColor = priorityColors[p.priority?.toLowerCase()] || '#64748b';
              return (
                <div key={p.id} className="premium-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px' }}>
                    <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {p.title}
                    </h3>
                    <span style={{
                      fontSize: '0.65rem',
                      fontWeight: 700,
                      color: '#ffffff',
                      background: badgeColor,
                      padding: '2px 8px',
                      borderRadius: '4px',
                      textTransform: 'uppercase'
                    }}>
                      {p.priority || 'medium'}
                    </span>
                  </div>

                  <p style={{ margin: '0 0 16px', fontSize: '0.85rem', color: '#475569', lineHeight: '1.5', flexGrow: 1 }}>
                    {p.description}
                  </p>

                  <div style={{ marginBottom: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px', fontWeight: 500 }}>
                      <span>Progress</span>
                      <span>{p.progress ?? 0}%</span>
                    </div>
                    <div style={{ height: '6px', background: '#f1f5f9', borderRadius: '3px', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${p.progress ?? 0}%`, background: '#9c1b2f', borderRadius: '3px' }} />
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #f1f5f9', paddingTop: '12px', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    <span>Status: <strong style={{ textTransform: 'capitalize', color: 'var(--text-primary)' }}>{statusStr}</strong></span>
                    {p.dueDate && <span>Due: {formatDate(p.dueDate)}</span>}
                  </div>
                </div>
              );
            })}

            {activeInitiatives.length === 0 && (
              <div style={{ gridColumn: '1 / -1', padding: '48px', textAlign: 'center', background: '#ffffff', border: '1px dashed #cbd5e1', borderRadius: '12px' }}>
                <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.9rem' }}>No active campaigns or initiatives registered.</p>
              </div>
            )}
          </div>
        </section>

        {/* 4. Meet the Team Section */}
        <section id="team" style={{ marginBottom: '80px', scrollMarginTop: '80px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginBottom: '32px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: 'rgba(156, 27, 47, 0.1)', color: '#9c1b2f', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem' }}>
                <LuAward />
              </div>
              <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.65rem', fontWeight: 700, margin: 0 }}>
                Meet Your Student Officers
              </h2>
            </div>

            {/* Department Filter tabs */}
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', background: '#f1f5f9', padding: '4px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              {teamDepartmentsList.map((dept) => (
                <button
                  key={dept}
                  onClick={() => setActiveTeamDept(dept)}
                  style={{
                    borderRadius: '6px',
                    padding: '6px 12px',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: activeTeamDept === dept ? '#ffffff' : 'transparent',
                    color: activeTeamDept === dept ? '#9c1b2f' : '#64748b',
                    boxShadow: activeTeamDept === dept ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {dept}
                </button>
              ))}
            </div>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: '24px'
          }}>
            {filteredTeamMembers.map((m) => (
              <div key={m.id} className="premium-card team-member-card" style={{ padding: '24px', alignItems: 'center', textAlign: 'center' }}>
                
                {/* Public initials avatar - strictly no img tag as requested */}
                <div className="public-avatar" style={{ marginBottom: '16px' }}>
                  {getInitials(m.name)}
                </div>

                <h3 style={{ margin: '0 0 4px', fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {m.name}
                </h3>
                
                <span style={{ fontSize: '0.8rem', color: '#9c1b2f', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
                  {m.role || 'Officer'}
                </span>

                <span style={{
                  fontSize: '0.65rem',
                  fontWeight: 700,
                  background: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  color: '#475569',
                  padding: '2px 8px',
                  borderRadius: '4px',
                  textTransform: 'uppercase',
                  display: 'inline-block',
                  marginBottom: '16px'
                }}>
                  {m.department}
                </span>

                {/* Connect action icons */}
                <div style={{ display: 'flex', gap: '8px', marginTop: 'auto', borderTop: '1px solid #f1f5f9', paddingTop: '16px', width: '100%', justifyContent: 'center' }}>
                  {m.email && (
                    <a
                      href={`mailto:${m.email}`}
                      title={`Email ${m.name}`}
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '6px',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#475569',
                        transition: 'all 0.2s'
                      }}
                      onMouseOver={(e) => { e.currentTarget.style.color = '#9c1b2f'; e.currentTarget.style.borderColor = '#9c1b2f'; }}
                      onMouseOut={(e) => { e.currentTarget.style.color = '#475569'; e.currentTarget.style.borderColor = '#e2e8f0'; }}
                    >
                      <LuMail size={15} />
                    </a>
                  )}
                  {m.linkedin && (
                    <a
                      href={m.linkedin}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="LinkedIn profile"
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '6px',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#475569',
                        transition: 'all 0.2s'
                      }}
                      onMouseOver={(e) => { e.currentTarget.style.color = '#9c1b2f'; e.currentTarget.style.borderColor = '#9c1b2f'; }}
                      onMouseOut={(e) => { e.currentTarget.style.color = '#475569'; e.currentTarget.style.borderColor = '#e2e8f0'; }}
                    >
                      <LuUser size={15} />
                    </a>
                  )}
                </div>
              </div>
            ))}

            {filteredTeamMembers.length === 0 && (
              <div style={{ gridColumn: '1 / -1', padding: '48px', textAlign: 'center', background: '#ffffff', border: '1px dashed #cbd5e1', borderRadius: '12px' }}>
                <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.9rem' }}>No student representatives in this department.</p>
              </div>
            )}
          </div>
        </section>

        {/* 5. Student Voice (Suggestion Box) Section */}
        <section id="feedback" style={{ scrollMarginTop: '80px' }}>
          <div style={{ maxWidth: '640px', margin: '0 auto' }}>
            <div style={{ textAlign: 'center', marginBottom: '28px' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(156, 27, 47, 0.1)', color: '#9c1b2f', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem', marginBottom: '12px' }}>
                <LuMessageSquare />
              </div>
              <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.65rem', fontWeight: 700, margin: 0 }}>
                Student Voice Suggestion Box
              </h2>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginTop: '6px' }}>
                Have an idea, Welfare concern, or feedback about campus services? Send a direct note to the Student Union Team.
              </p>
            </div>

            <div className="feedback-box">
              {suggestionStatus.success ? (
                <div style={{ textAlign: 'center', padding: '24px 0' }}>
                  <LuCircleCheck size={44} style={{ color: '#9c1b2f', marginBottom: '12px' }} />
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>Suggestion Received!</h3>
                  <p style={{ fontSize: '0.85rem', color: '#64748b', margin: 0 }}>
                    Thank you for sharing your feedback. The Student Union Team reviews suggestions regularly to improve campus life.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSuggestionSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }} className="form-row">
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                        Your Name (Optional)
                      </label>
                      <input
                        type="text"
                        placeholder="John Doe"
                        className="feedback-input"
                        value={suggestionForm.name}
                        onChange={(e) => setSuggestionForm(prev => ({ ...prev, name: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                        University Email (Optional)
                      </label>
                      <input
                        type="email"
                        placeholder="j.doe@uni.ac.uk"
                        className="feedback-input"
                        value={suggestionForm.email}
                        onChange={(e) => setSuggestionForm(prev => ({ ...prev, email: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                      Topic / Category
                    </label>
                    <select
                      className="feedback-input"
                      value={suggestionForm.topic}
                      onChange={(e) => setSuggestionForm(prev => ({ ...prev, topic: e.target.value }))}
                      style={{ appearance: 'none', backgroundPosition: 'right 16px center' }}
                    >
                      <option value="General">General / Other</option>
                      <option value="Welfare">Welfare & Support</option>
                      <option value="Events">Events & Societies</option>
                      <option value="Campus Services">Campus Services & Facilities</option>
                      <option value="Academic">Academic Affairs</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                      Your Suggestion *
                    </label>
                    <textarea
                      required
                      placeholder="Type your suggestion or feedback here..."
                      className="feedback-input"
                      rows={4}
                      value={suggestionForm.message}
                      onChange={(e) => setSuggestionForm(prev => ({ ...prev, message: e.target.value }))}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={suggestionStatus.submitted}
                    style={{
                      background: '#9c1b2f',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '12px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      boxShadow: '0 2px 8px rgba(156,27,47,0.15)',
                      marginTop: '4px'
                    }}
                  >
                    {suggestionStatus.submitted ? (
                      <span>Sending Feedback...</span>
                    ) : (
                      <>
                        <LuSend size={14} /> Send to Student Union Team
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>

      </main>

      {/* Footer */}
      <footer style={{ background: '#0f172a', color: '#94a3b8', padding: '40px 24px', textAlign: 'center', borderTop: '1px solid #1e293b' }}>
        <div style={{ fontSize: '0.82rem' }}>
          &copy; {new Date().getFullYear()} Student Union Team. All rights reserved.
        </div>
      </footer>

      {/* Public Event Details Modal */}
      <Modal
        isOpen={!!selectedEvent}
        onClose={() => setSelectedEvent(null)}
        title="Event Details"
      >
        {selectedEvent && (
          <div className="modal-body" style={{ maxWidth: '440px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', padding: '3px 10px', borderRadius: '4px', textTransform: 'uppercase' }}>
                {selectedEvent.category}
              </span>
              <span style={{ fontSize: '0.82rem', color: '#64748b', fontWeight: 500 }}>
                {formatDate(selectedEvent.date)}
              </span>
            </div>

            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', marginBottom: '12px', fontFamily: 'var(--font-heading)' }}>
              {selectedEvent.title}
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', background: '#f8fafc', padding: '16px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', color: '#475569' }}>
                <LuMapPin style={{ color: '#64748b' }} />
                <span><strong>Location:</strong> {selectedEvent.location}</span>
              </div>
              {selectedEvent.time && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', color: '#475569' }}>
                  <LuClock style={{ color: '#64748b' }} />
                  <span><strong>Time:</strong> {selectedEvent.time}</span>
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', color: '#475569' }}>
                <LuUser style={{ color: '#64748b' }} />
                <span><strong>Organiser:</strong> {getOrganizerName(selectedEvent.organizer)}</span>
              </div>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <h4 style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#94a3b8', letterSpacing: '0.5px', marginBottom: '6px', fontWeight: 600 }}>
                Description
              </h4>
              <p style={{ fontSize: '0.88rem', color: '#475569', lineHeight: '1.6', margin: 0 }}>
                {selectedEvent.description}
              </p>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '24px' }}>
              <button className="btn-secondary" onClick={() => setSelectedEvent(null)}>
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Sign Up Request Modal */}
      <Modal
        isOpen={signUpModalOpen}
        onClose={() => setSignUpModalOpen(false)}
        title="Student Union Team Application"
      >
        <form onSubmit={handleSignUpSubmit} className="modal-body" style={{ maxWidth: '440px' }}>
          <p style={{ fontSize: '0.85rem', color: '#64748b', marginBottom: '16px', lineHeight: '1.5' }}>
            Interested in joining the Student Union Team? Submit your request below, and our administration will review and set up your login credentials.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '20px' }}>
            <div className="form-group">
              <label>Full Name</label>
              <input
                required
                className="form-input"
                type="text"
                placeholder="Enter your full name"
                value={signUpForm.name}
                onChange={(e) => setSignUpForm(prev => ({ ...prev, name: e.target.value }))}
              />
            </div>
            
            <div className="form-group">
              <label>University Email</label>
              <input
                required
                className="form-input"
                type="email"
                placeholder="username@university.ac.uk"
                value={signUpForm.email}
                onChange={(e) => setSignUpForm(prev => ({ ...prev, email: e.target.value }))}
              />
            </div>

            <div className="form-group">
              <label>Department of Interest</label>
              <select
                className="form-select"
                value={signUpForm.department}
                onChange={(e) => setSignUpForm(prev => ({ ...prev, department: e.target.value }))}
              >
                <option value="Executive">Executive</option>
                <option value="Events">Events</option>
                <option value="Marketing">Marketing</option>
                <option value="Finance">Finance</option>
                <option value="Welfare">Welfare</option>
                <option value="Academic Affairs">Academic Affairs</option>
              </select>
            </div>

            <div className="form-group">
              <label>Briefly, why do you want to join?</label>
              <textarea
                className="form-textarea"
                rows={3}
                placeholder="Tell us about your motivation..."
                value={signUpForm.reason}
                onChange={(e) => setSignUpForm(prev => ({ ...prev, reason: e.target.value }))}
              />
            </div>
          </div>

          <div className="form-actions">
            <button type="button" className="btn-secondary" onClick={() => setSignUpModalOpen(false)}>Cancel</button>
            <button
              type="submit"
              disabled={signUpSubmitted}
              className="btn-primary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                background: '#9c1b2f',
                color: '#ffffff'
              }}
            >
              {signUpSubmitted ? (
                <>Sending...</>
              ) : (
                <>
                  <LuSend size={14} /> Submit Application
                </>
              )}
            </button>
          </div>
        </form>
      </Modal>

    </div>
  );
}
