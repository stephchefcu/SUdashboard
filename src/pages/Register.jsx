import { useState, useMemo, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { compressImage, snapToOption, socialLink } from '../utils/helpers';
import TagInput from '../components/TagInput';

export default function Register() {
  const { departments = [], directory = [], settings = {}, register, checkPasswordPolicy, getMinPasswordLength } = useData();
  const navigate = useNavigate();

  // Label the password field from the LIVE server policy rather than a
  // hardcoded number, so the hint can't drift out of sync with what Firebase
  // actually enforces. Stays null (and the hint is omitted) if it can't be read.
  const [minPwLength, setMinPwLength] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getMinPasswordLength?.().then((n) => { if (!cancelled) setMinPwLength(n); });
    return () => { cancelled = true; };
  }, [getMinPasswordLength]);

  // The registration page uses its own light palette; keep it light even if the
  // visitor previously enabled dark mode while signed in.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'light');
  }, []);

  // Dropdown options come from the public settings/departments collections
  // (the members collection is not readable while logged out).
  const availableDepartments = useMemo(() => {
    const fromSettings = settings.registration?.departments || settings.departments || [];
    const fromDepts = departments.map(d => d && (d.name || d.title)).filter(Boolean);
    const combined = Array.from(new Set([...fromSettings, ...fromDepts])).filter(Boolean);
    return combined.length > 0 ? combined : ['Executive', 'Events', 'Marketing', 'Finance', 'Welfare', 'Academic Affairs', 'General'];
  }, [settings, departments]);

  const availableCities = useMemo(() => {
    const fromSettings = settings.registration?.cities || settings.cities || [];
    const combined = Array.from(new Set([...fromSettings])).filter(Boolean);
    return combined.length > 0 ? combined : ['Tashkent', 'Samarkand', 'Bukhara', 'Namangan', 'Andijan', 'Fergana', 'Nukus', 'Khiva'];
  }, [settings]);

  const availableBranches = useMemo(() => {
    const fromSettings = settings.registration?.branches || settings.branches || [];
    const combined = Array.from(new Set([...fromSettings])).filter(Boolean);
    return combined.length > 0 ? combined : ['Main Campus', 'North Campus', 'South Campus', 'City Center Campus', 'Online / Remote'];
  }, [settings]);

  const [form, setForm] = useState({
    name: '',
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
    phone: '',
    telegram: '',
    birthDate: '',
    department: 'Events',
    role: 'Member',
    reportsTo: null,
    city: 'Tashkent',
    branch: 'Main Campus',
    currentSchool: '',
    dreamUniversity: '',
    major: '',
    interests: [],
    skills: [],
    socialLinkedin: '',
    socialInstagram: '',
    avatar: ''
  });

  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [managerSearch, setManagerSearch] = useState('');
  const [showManagerDropdown, setShowManagerDropdown] = useState(false);
  const [showMore, setShowMore] = useState(false); // optional details, collapsed by default

  const filteredManagers = useMemo(() => {
    if (!managerSearch.trim()) return directory;
    const q = managerSearch.toLowerCase();
    return directory.filter(m => {
      if (!m) return false;
      return (m.name && m.name.toLowerCase().includes(q)) ||
        (m.role && m.role.toLowerCase().includes(q)) ||
        (m.department && m.department.toLowerCase().includes(q));
    });
  }, [directory, managerSearch]);

  const selectedManager = useMemo(() => {
    if (!form.reportsTo) return null;
    return directory.find(m => m.id === form.reportsTo) || null;
  }, [directory, form.reportsTo]);

  const validate = async () => {
    const newErrors = {};
    if (!form.name.trim()) newErrors.name = 'Full Name is required';
    // Username is optional (one is generated from the email); validate only if given.
    if (form.username.trim() && !/^[a-zA-Z0-9_.-]+$/.test(form.username.trim())) {
      newErrors.username = 'Only letters, numbers, dots, and underscores allowed';
    }
    if (!form.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      newErrors.email = 'Please enter a valid email address';
    }

    if (!form.password) {
      newErrors.password = 'Password is required';
    } else {
      // Checked against the live server policy; fails open, so a network blip
      // lets the submit through and the server returns the precise error.
      const pwError = await checkPasswordPolicy?.(form.password);
      if (pwError) newErrors.password = pwError;
    }
    if (form.password !== form.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }

    // Only what an admin needs to approve someone and what we need to reach
    // them. Everything else is optional and can be filled in later from the
    // profile — the old all-mandatory form was where people gave up.
    if (!form.telegram.trim()) newErrors.telegram = 'Telegram username is required';
    if (!form.department) newErrors.department = 'Department is required';

    // An error inside the collapsed optional section must be visible.
    if (newErrors.username || newErrors.avatar) setShowMore(true);
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Keep the dropdown selections in sync with the actual available options.
  // A controlled <select> whose value isn't among its <option>s shows the first
  // option but keeps the stale state value, which would silently save a default
  // (e.g. "Events") the applicant never picked. Snap each field to a valid option.
  useEffect(() => {
    setForm(prev => {
      const department = snapToOption(prev.department, availableDepartments);
      const city = snapToOption(prev.city, availableCities);
      const branch = snapToOption(prev.branch, availableBranches);
      if (department === prev.department && city === prev.city && branch === prev.branch) return prev;
      return { ...prev, department, city, branch };
    });
  }, [availableDepartments, availableCities, availableBranches]);

  const handleChange = (field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: null }));
    }
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so picking the same file again after an error retries
    if (!file) return;
    setErrors(prev => ({ ...prev, avatar: '' }));
    try {
      const compressed = await compressImage(file, 400, 0.7);
      handleChange('avatar', compressed);
    } catch (err) {
      console.error('Image compression error:', err);
      setErrors(prev => ({ ...prev, avatar: err?.message || 'Could not use this photo. Please try a different one.' }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!(await validate())) return;

    setSubmitting(true);
    setErrors({});

    try {
      const skillsArray = Array.isArray(form.skills) ? form.skills : [];
      const interestsArray = Array.isArray(form.interests) ? form.interests : [];

      const additionalData = {
        username: form.username.trim(),
        name: form.name.trim(),
        telegram: form.telegram.trim(),
        department: form.department || availableDepartments[0] || 'General',
        role: form.role.trim() || 'Member',
        reportsTo: form.reportsTo || null,
        phone: form.phone.trim(),
        birthDate: form.birthDate,
        city: form.city || availableCities[0] || 'Tashkent',
        branch: form.branch || availableBranches[0] || 'Main Campus',
        currentSchool: form.currentSchool.trim(),
        dreamUniversity: form.dreamUniversity.trim(),
        major: form.major.trim(),
        faculty: form.major.trim(), // Combined Major and Faculty
        interests: interestsArray,
        skills: skillsArray,
        socialLinks: {
          linkedin: socialLink('linkedin', form.socialLinkedin),
          instagram: socialLink('instagram', form.socialInstagram)
        },
        avatar: form.avatar.trim()
      };

      const res = await register(form.email.trim(), form.password, form.name.trim(), additionalData);
      if (res?.status === 'pending') {
        setSubmitted(true);
      } else {
        navigate('/app');
      }
    } catch (err) {
      console.error('Registration failed:', err);
      setErrors({ general: err.message || 'Failed to register account. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div style={{ padding: '48px 24px', minHeight: '100vh', background: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ maxWidth: '560px', width: '100%', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '24px', padding: '48px 36px', textAlign: 'center', boxShadow: '0 10px 30px -5px rgba(0,0,0,0.05)', animation: 'fadeIn 0.3s ease' }}>
          <div style={{ width: '72px', height: '72px', borderRadius: '50%', background: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2.2rem', margin: '0 auto 24px' }}>
            ✓
          </div>
          <h2 style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', marginBottom: '12px', fontFamily: 'var(--font-heading)' }}>
            You're almost in!
          </h2>
          <p style={{ fontSize: '1rem', color: '#475569', lineHeight: '1.6', marginBottom: '28px' }}>
            Thanks for signing up! Your request to join the SU team is with the admins now.
          </p>
          <div style={{ background: '#f8fafc', padding: '20px', borderRadius: '14px', border: '1px solid #e2e8f0', marginBottom: '32px', textAlign: 'left', fontSize: '0.9rem', color: '#334155' }}>
            <div style={{ fontWeight: 700, marginBottom: '8px', color: '#0f172a' }}>What happens next?</div>
            <ul style={{ margin: 0, paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <li>An admin reviews your request.</li>
              <li>You'll get an email when you're approved — with a link to connect Telegram, so you never miss a meeting or event.</li>
              <li>Then sign in with your email and password, and fill in the rest of your profile whenever you like.</li>
            </ul>
          </div>
          <Link to="/" className="btn-primary" style={{ display: 'inline-block', width: '100%', padding: '14px 28px', textDecoration: 'none', fontWeight: 700, borderRadius: '12px', background: '#9c1b2f', color: '#ffffff', textAlign: 'center', fontSize: '1rem' }}>
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '48px 24px', minHeight: '100vh', background: '#f8fafc', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ maxWidth: '1080px', width: '100%' }}>
        
        {/* Back Link */}
        <div style={{ marginBottom: '32px' }}>
          <Link to="/" style={{ color: '#64748b', textDecoration: 'none', fontSize: '0.9rem', fontWeight: 600, transition: 'color 0.2s' }}>
            &larr; Back to sign in
          </Link>
        </div>

        {/* Header (No Logo, Normal Case) */}
        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <h1 style={{ fontSize: '2.2rem', fontWeight: 800, color: '#0f172a', marginBottom: '8px', letterSpacing: '-0.02em', fontFamily: 'var(--font-heading)' }}>
            Join the SU team
          </h1>
          <p style={{ color: '#64748b', fontSize: '1rem' }}>
            It takes a minute — just the essentials. An admin approves new members before they can sign in.
          </p>
        </div>

        {errors.general && (
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#9c1b2f', padding: '16px 20px', borderRadius: '12px', fontSize: '0.9rem', fontWeight: 600, marginBottom: '28px' }}>
            {errors.general}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          
          {/* The only required part: what an admin needs to approve someone and
              what we need to reach them. Everything else is optional below and
              can be added later from the profile — a 3½-screen form of
              mandatory fields was where people gave up. */}
          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '20px', padding: '28px', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', gap: '18px' }} >
            <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px', margin: 0, fontFamily: 'var(--font-heading)' }}>Your account</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '16px' }}>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Full Name *</label>
                  <input
                    required
                    type="text"
                    placeholder="Alex Rivera"
                    value={form.name}
                    onChange={(e) => handleChange('name', e.target.value)}
                    className={`form-input ${errors.name ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                  {errors.name && <span style={{ fontSize: '0.75rem', color: '#9c1b2f', marginTop: '4px', display: 'block', fontWeight: 600 }}>{errors.name}</span>}
                </div>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Email Address *</label>
                  <input
                    required
                    type="email"
                    placeholder="alex@university.edu"
                    value={form.email}
                    onChange={(e) => handleChange('email', e.target.value)}
                    className={`form-input ${errors.email ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                  {errors.email && <span style={{ fontSize: '0.75rem', color: '#9c1b2f', marginTop: '4px', display: 'block', fontWeight: 600 }}>{errors.email}</span>}
                </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '16px' }}>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Password *{minPwLength ? ` (Min ${minPwLength} chars)` : ''}</label>
                  <input
                    required
                    type="password"
                    placeholder="••••••••"
                    value={form.password}
                    onChange={(e) => handleChange('password', e.target.value)}
                    className={`form-input ${errors.password ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                  {errors.password && <span style={{ fontSize: '0.75rem', color: '#9c1b2f', marginTop: '4px', display: 'block', fontWeight: 600 }}>{errors.password}</span>}
                </div>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Confirm Password *</label>
                  <input
                    required
                    type="password"
                    placeholder="••••••••"
                    value={form.confirmPassword}
                    onChange={(e) => handleChange('confirmPassword', e.target.value)}
                    className={`form-input ${errors.confirmPassword ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                  {errors.confirmPassword && <span style={{ fontSize: '0.75rem', color: '#9c1b2f', marginTop: '4px', display: 'block', fontWeight: 600 }}>{errors.confirmPassword}</span>}
                </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '16px' }}>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Department *</label>
                  <select
                    required
                    value={form.department}
                    onChange={(e) => handleChange('department', e.target.value)}
                    className={`form-select ${errors.department ? 'input-error' : ''}`}
                    style={{ margin: 0, width: '100%' }}
                  >
                    {availableDepartments.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Telegram Username *</label>
                  <input
                    required
                    type="text"
                    placeholder="@username"
                    value={form.telegram}
                    onChange={(e) => handleChange('telegram', e.target.value)}
                    className={`form-input ${errors.telegram ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                  {errors.telegram && <span style={{ fontSize: '0.75rem', color: '#9c1b2f', marginTop: '4px', display: 'block', fontWeight: 600 }}>{errors.telegram}</span>}
                </div>
            </div>
<div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                  Who's your lead? <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional — an admin can set this)</span>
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
                      onClick={() => handleChange('reportsTo', null)}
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
                      placeholder="🔍 Search people by name, role, or department... (Leave blank if None / Executive Board)"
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
                            handleChange('reportsTo', null);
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
                              handleChange('reportsTo', m.id);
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
                              background: '#ffffff',
                              transition: 'background 0.15s'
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
                        {filteredManagers.length === 0 && (
                          <div style={{ padding: '16px', fontSize: '0.85rem', color: '#94a3b8', fontStyle: 'italic', textAlign: 'center' }}>
                            No matching team members found.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
          </div>

          {/* Optional details, collapsed by default */}
          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            aria-expanded={showMore}
            style={{ width: '100%', margin: '20px 0', padding: '14px 18px', borderRadius: '14px', border: '1px dashed #cbd5e1', background: '#f8fafc', color: '#334155', fontWeight: 650, fontSize: '0.92rem', cursor: 'pointer', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <span>More about you <span style={{ fontWeight: 500, color: '#64748b' }}>— optional, you can add this later from your profile</span></span>
            <span aria-hidden="true">{showMore ? '−' : '+'}</span>
          </button>

          {showMore && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: '24px', marginBottom: '28px' }}>
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '20px', padding: '28px', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px', margin: 0, fontFamily: 'var(--font-heading)' }}>About you</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '16px' }}>
<div className="form-group" style={{ margin: 0 }}>
                  <label title="Leave blank and we'll make one from your email" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Username <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span></label>
                  <input
                    type="text"
                    placeholder="alexrivera"
                    value={form.username}
                    onChange={(e) => handleChange('username', e.target.value)}
                    className={`form-input ${errors.username ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                  {errors.username && <span style={{ fontSize: '0.75rem', color: '#9c1b2f', marginTop: '4px', display: 'block', fontWeight: 600 }}>{errors.username}</span>}
                </div>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Union Title / Role <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span></label>
                  <input
                    type="text"
                    placeholder="Events Officer / Member"
                    value={form.role}
                    onChange={(e) => handleChange('role', e.target.value)}
                    className={`form-input ${errors.role ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '16px' }}>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Phone Number <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span></label>
                  <input
                    type="text"
                    placeholder="+998 90 000 0000"
                    value={form.phone}
                    onChange={(e) => handleChange('phone', e.target.value)}
                    className={`form-input ${errors.phone ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                  {errors.phone && <span style={{ fontSize: '0.75rem', color: '#9c1b2f', marginTop: '4px', display: 'block', fontWeight: 600 }}>{errors.phone}</span>}
                </div>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Birth Date <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span></label>
                  <input
                    type="date"
                    value={form.birthDate}
                    onChange={(e) => handleChange('birthDate', e.target.value)}
                    className={`form-input ${errors.birthDate ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                  {errors.birthDate && <span style={{ fontSize: '0.75rem', color: '#9c1b2f', marginTop: '4px', display: 'block', fontWeight: 600 }}>{errors.birthDate}</span>}
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '16px' }}>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>City <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span></label>
                  <select
                    value={form.city}
                    onChange={(e) => handleChange('city', e.target.value)}
                    className={`form-select ${errors.city ? 'input-error' : ''}`}
                    style={{ margin: 0, width: '100%' }}
                  >
                    {availableCities.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Branch / Campus <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span></label>
                  <select
                    value={form.branch}
                    onChange={(e) => handleChange('branch', e.target.value)}
                    className={`form-select ${errors.branch ? 'input-error' : ''}`}
                    style={{ margin: 0, width: '100%' }}
                  >
                    {availableBranches.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '20px', padding: '28px', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px', margin: 0, fontFamily: 'var(--font-heading)' }}>Studies &amp; interests</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '16px' }}>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Current School / College <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span></label>
                  <input
                    type="text"
                    placeholder="Academic Lyceum / WIUT"
                    value={form.currentSchool}
                    onChange={(e) => handleChange('currentSchool', e.target.value)}
                    className={`form-input ${errors.currentSchool ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                </div>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Dream University / Ambition <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span></label>
                  <input
                    type="text"
                    placeholder="Oxford / Cambridge / Harvard"
                    value={form.dreamUniversity}
                    onChange={(e) => handleChange('dreamUniversity', e.target.value)}
                    className={`form-input ${errors.dreamUniversity ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                </div>
              </div>
<div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Major / Faculty <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span></label>
                <input
                  type="text"
                  placeholder="Economics / Business / IT"
                  value={form.major}
                  onChange={(e) => handleChange('major', e.target.value)}
                  className={`form-input ${errors.major ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '16px' }}>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Interests <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span></label>
                  <TagInput
                    value={form.interests}
                    onChange={(next) => handleChange('interests', next)}
                    placeholder="e.g. Coding, Football, Music"
                    error={!!errors.interests}
                  />
                </div>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Skills &amp; Competencies <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span></label>
                  <TagInput
                    value={form.skills}
                    onChange={(next) => handleChange('skills', next)}
                    placeholder="e.g. Leadership, Event Planning"
                    error={!!errors.skills}
                  />
                </div>
              </div>
            </div>

            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '20px', padding: '28px', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px', margin: 0, fontFamily: 'var(--font-heading)' }}>Photo &amp; links</h3>
<div style={{ padding: '20px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: '#0f172a', marginBottom: '14px' }}>
                  Profile Picture <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span>
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '18px', flexWrap: 'wrap' }}>
                  <div style={{ width: '72px', height: '72px', borderRadius: '50%', background: '#f1f5f9', border: '1px solid #cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0, fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>
                    {form.avatar ? (
                      <img src={form.avatar} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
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
                    {errors.avatar && <span style={{ fontSize: '0.78rem', color: '#9c1b2f', fontWeight: 600 }}>{errors.avatar}</span>}
                  </div>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '16px' }}>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>LinkedIn <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span></label>
                  <input
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    placeholder="linkedin.com/in/yourname"
                    value={form.socialLinkedin}
                    onChange={(e) => handleChange('socialLinkedin', e.target.value)}
                    className="form-input"
                    style={{ margin: 0 }}
                  />
                </div>
<div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Instagram <span style={{ fontWeight: 500, color: '#94a3b8' }}>(optional)</span></label>
                  <input
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    placeholder="@yourhandle"
                    value={form.socialInstagram}
                    onChange={(e) => handleChange('socialInstagram', e.target.value)}
                    className="form-input"
                    style={{ margin: 0 }}
                  />
                </div>
              </div>
            </div>
          </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={submitting}
            style={{
              width: '100%',
              background: '#9c1b2f',
              color: '#ffffff',
              padding: '18px',
              borderRadius: '50px',
              fontWeight: 700,
              fontSize: '1.05rem',
              border: 'none',
              cursor: submitting ? 'not-allowed' : 'pointer',
              opacity: submitting ? 0.7 : 1,
              boxShadow: '0 6px 20px rgba(156, 27, 47, 0.3)',
              transition: 'all 0.2s',
              textAlign: 'center'
            }}
          >
            {submitting ? 'Creating your account…' : 'Join the SU team'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: '28px', paddingTop: '24px', borderTop: '1px solid #e2e8f0', fontSize: '0.95rem', color: '#64748b' }}>
          Already registered?{' '}
          <Link to="/" style={{ color: '#9c1b2f', fontWeight: 700, textDecoration: 'none' }}>
            Sign in
          </Link>
        </div>

      </div>
    </div>
  );
}
