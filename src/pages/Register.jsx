import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { LuUserPlus, LuBadgeAlert, LuArrowLeft, LuSparkles } from 'react-icons/lu';
import { useData } from '../context/DataContext';

export default function Register() {
  const { departments = [], register } = useData();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    phone: '',
    birthDate: '',
    telegram: '',
    department: 'Events',
    role: 'Member',
    city: '',
    branch: 'Main Campus',
    currentSchool: '',
    dreamUniversity: '',
    major: '',
    faculty: '',
    level: 'Undergraduate',
    year: 'Year 1',
    interests: '',
    skills: '',
    bio: '',
    socialLinkedin: '',
    socialInstagram: '',
    avatar: ''
  });

  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const newErrors = {};
    if (!form.name.trim()) newErrors.name = 'Full Name is required';
    if (!form.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      newErrors.email = 'Please enter a valid email address';
    }

    if (!form.password) {
      newErrors.password = 'Password is required';
    } else if (form.password.length < 6) {
      newErrors.password = 'Password must be at least 6 characters';
    }
    if (form.password !== form.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }

    if (!form.phone.trim()) newErrors.phone = 'Phone number is required';
    if (!form.birthDate) newErrors.birthDate = 'Birth date is required';
    if (!form.telegram.trim()) newErrors.telegram = 'Telegram username is required';
    if (!form.department) newErrors.department = 'Department is required';
    if (!form.role.trim()) newErrors.role = 'Role is required';
    if (!form.city.trim()) newErrors.city = 'City is required';
    if (!form.branch.trim()) newErrors.branch = 'Branch/Campus is required';
    if (!form.currentSchool.trim()) newErrors.currentSchool = 'Current school is required';
    if (!form.dreamUniversity.trim()) newErrors.dreamUniversity = 'Dream university is required';
    if (!form.major.trim()) newErrors.major = 'Major is required';
    if (!form.faculty.trim()) newErrors.faculty = 'Faculty is required';
    if (!form.level) newErrors.level = 'Academic level is required';
    if (!form.year) newErrors.year = 'Year of study is required';
    if (!form.interests.trim()) newErrors.interests = 'Interests are required';
    if (!form.skills.trim()) newErrors.skills = 'Skills are required';
    if (!form.bio.trim()) newErrors.bio = 'Bio is required';
    if (!form.avatar.trim()) newErrors.avatar = 'Profile picture is mandatory';

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleChange = (field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: null }));
    }
  };

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        setErrors(prev => ({ ...prev, avatar: 'Image size must be under 2MB' }));
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        handleChange('avatar', reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    setErrors({});

    try {
      const skillsArray = form.skills
        ? form.skills.split(',').map(s => s.trim()).filter(Boolean)
        : [];
      
      const interestsArray = form.interests
        ? form.interests.split(',').map(s => s.trim()).filter(Boolean)
        : [];

      const additionalData = {
        name: form.name.trim(),
        department: form.department,
        role: form.role.trim() || 'Member',
        phone: form.phone.trim(),
        birthDate: form.birthDate,
        telegram: form.telegram.trim(),
        city: form.city.trim(),
        branch: form.branch.trim(),
        currentSchool: form.currentSchool.trim(),
        dreamUniversity: form.dreamUniversity.trim(),
        major: form.major.trim(),
        faculty: form.faculty.trim(),
        level: form.level,
        year: form.year,
        interests: interestsArray,
        bio: form.bio.trim() || `Student union member in ${form.department}.`,
        skills: skillsArray,
        socialLinks: {
          linkedin: form.socialLinkedin.trim(),
          instagram: form.socialInstagram.trim()
        },
        avatar: form.avatar.trim()
      };

      await register(form.email.trim(), form.password, form.name.trim(), additionalData);
      navigate('/app');
    } catch (err) {
      console.error('Registration failed:', err);
      let msg = 'Failed to register account. Please try again.';
      if (err.code === 'auth/email-already-in-use') {
        msg = 'This email address is already registered.';
      } else if (err.code === 'auth/weak-password') {
        msg = 'Password is too weak. Please use at least 6 characters.';
      } else if (err.code === 'auth/invalid-email') {
        msg = 'Invalid email address format.';
      } else if (err.message) {
        msg = err.message;
      }
      setErrors({ general: msg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="admin-login-wrapper" style={{ padding: '40px 20px', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-secondary)' }}>
      <div className="admin-login-card glass-panel" style={{ maxWidth: '680px', width: '100%', padding: '36px 40px', borderRadius: '16px', boxShadow: '0 12px 40px rgba(0,0,0,0.1)' }}>
        
        {/* Back Link */}
        <div style={{ marginBottom: '24px' }}>
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '0.85rem', fontWeight: 600, transition: 'color 0.2s' }} className="hover-accent">
            <LuArrowLeft size={16} /> Back to Home Page
          </Link>
        </div>

        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '30px' }}>
          <div className="admin-login-logo" style={{ marginBottom: '16px' }}>
            <img src="/logo.png" alt="Logo" style={{ width: '56px', height: '56px', objectFit: 'contain' }} />
          </div>
          <h2 className="admin-login-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontSize: '1.6rem', marginBottom: '8px' }}>
            <LuUserPlus style={{ color: 'var(--accent-start)' }} />
            Member Registration
          </h2>
          <p className="admin-login-subtitle">Join the Student Union Team. Create your account to access the workspace.</p>
        </div>

        {errors.general && (
          <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#ef4444', padding: '12px 16px', borderRadius: '8px', fontSize: '0.85rem', fontWeight: 600, marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px', animation: 'shake 0.3s' }}>
            <LuBadgeAlert style={{ fontSize: '1.1rem', flexShrink: 0 }} />
            <span>{errors.general}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
          {/* SECTION 1: IDENTITY & CONTACT (MANDATORY) */}
          <div>
            <h4 style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '0 0 16px', fontWeight: 700, letterSpacing: '0.5px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <LuSparkles style={{ color: 'var(--accent-start)' }} /> 1. Identity & Contact (All Required)
            </h4>
            
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Full Name *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Alex Rivera"
                  value={form.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  className={`form-input ${errors.name ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
                {errors.name && <span style={{ fontSize: '0.75rem', color: '#ef4444', marginTop: '4px', display: 'block', fontWeight: 500 }}>{errors.name}</span>}
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Email Address *</label>
                <input
                  required
                  type="email"
                  placeholder="e.g. alex@university.edu"
                  value={form.email}
                  onChange={(e) => handleChange('email', e.target.value)}
                  className={`form-input ${errors.email ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
                {errors.email && <span style={{ fontSize: '0.75rem', color: '#ef4444', marginTop: '4px', display: 'block', fontWeight: 500 }}>{errors.email}</span>}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Password * (Min 6 chars)</label>
                <input
                  required
                  type="password"
                  placeholder="••••••••"
                  value={form.password}
                  onChange={(e) => handleChange('password', e.target.value)}
                  className={`form-input ${errors.password ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
                {errors.password && <span style={{ fontSize: '0.75rem', color: '#ef4444', marginTop: '4px', display: 'block', fontWeight: 500 }}>{errors.password}</span>}
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Confirm Password *</label>
                <input
                  required
                  type="password"
                  placeholder="••••••••"
                  value={form.confirmPassword}
                  onChange={(e) => handleChange('confirmPassword', e.target.value)}
                  className={`form-input ${errors.confirmPassword ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
                {errors.confirmPassword && <span style={{ fontSize: '0.75rem', color: '#ef4444', marginTop: '4px', display: 'block', fontWeight: 500 }}>{errors.confirmPassword}</span>}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Phone Number *</label>
                <input
                  required
                  type="text"
                  placeholder="+998 90 000 0000"
                  value={form.phone}
                  onChange={(e) => handleChange('phone', e.target.value)}
                  className={`form-input ${errors.phone ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
                {errors.phone && <span style={{ fontSize: '0.75rem', color: '#ef4444', marginTop: '4px', display: 'block', fontWeight: 500 }}>{errors.phone}</span>}
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Birth Date *</label>
                <input
                  required
                  type="date"
                  value={form.birthDate}
                  onChange={(e) => handleChange('birthDate', e.target.value)}
                  className={`form-input ${errors.birthDate ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
                {errors.birthDate && <span style={{ fontSize: '0.75rem', color: '#ef4444', marginTop: '4px', display: 'block', fontWeight: 500 }}>{errors.birthDate}</span>}
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Telegram Handle *</label>
                <input
                  required
                  type="text"
                  placeholder="@username"
                  value={form.telegram}
                  onChange={(e) => handleChange('telegram', e.target.value)}
                  className={`form-input ${errors.telegram ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
                {errors.telegram && <span style={{ fontSize: '0.75rem', color: '#ef4444', marginTop: '4px', display: 'block', fontWeight: 500 }}>{errors.telegram}</span>}
              </div>
            </div>
          </div>

          {/* SECTION 2: UNION ASSIGNMENT & ROLE (MANDATORY) */}
          <div>
            <h4 style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '0 0 16px', fontWeight: 700, letterSpacing: '0.5px' }}>
              2. Union Assignment & Location (All Required)
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '16px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Department *</label>
                <select
                  required
                  value={form.department}
                  onChange={(e) => handleChange('department', e.target.value)}
                  className={`form-select ${errors.department ? 'input-error' : ''}`}
                  style={{ margin: 0, width: '100%' }}
                >
                  {departments.length > 0 ? (
                    departments.map((d) => (
                      <option key={d.id} value={d.name}>{d.name}</option>
                    ))
                  ) : (
                    <>
                      <option value="Executive">Executive</option>
                      <option value="Events">Events</option>
                      <option value="Marketing">Marketing</option>
                      <option value="Finance">Finance</option>
                      <option value="Welfare">Welfare</option>
                      <option value="Academic Affairs">Academic Affairs</option>
                      <option value="General">General</option>
                    </>
                  )}
                </select>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Union Title / Role *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Events Officer / Member"
                  value={form.role}
                  onChange={(e) => handleChange('role', e.target.value)}
                  className={`form-input ${errors.role ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>City *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Tashkent"
                  value={form.city}
                  onChange={(e) => handleChange('city', e.target.value)}
                  className={`form-input ${errors.city ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Branch / Campus *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Main Campus"
                  value={form.branch}
                  onChange={(e) => handleChange('branch', e.target.value)}
                  className={`form-input ${errors.branch ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
              </div>
            </div>
          </div>

          {/* SECTION 3: ACADEMIC & PERSONAL BACKGROUND (MANDATORY) */}
          <div>
            <h4 style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '0 0 16px', fontWeight: 700, letterSpacing: '0.5px' }}>
              3. Academic & Personal Background (All Required)
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Current School / College *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Academic Lyceum / WIUT"
                  value={form.currentSchool}
                  onChange={(e) => handleChange('currentSchool', e.target.value)}
                  className={`form-input ${errors.currentSchool ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Dream University / Ambition *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Oxford / Cambridge / Harvard"
                  value={form.dreamUniversity}
                  onChange={(e) => handleChange('dreamUniversity', e.target.value)}
                  className={`form-input ${errors.dreamUniversity ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '16px', marginBottom: '16px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Faculty / School *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Business / IT"
                  value={form.faculty}
                  onChange={(e) => handleChange('faculty', e.target.value)}
                  className={`form-input ${errors.faculty ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Major / Field of Study *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Economics"
                  value={form.major}
                  onChange={(e) => handleChange('major', e.target.value)}
                  className={`form-input ${errors.major ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Academic Level *</label>
                <select
                  required
                  value={form.level}
                  onChange={(e) => handleChange('level', e.target.value)}
                  className="form-select"
                  style={{ margin: 0, width: '100%' }}
                >
                  <option value="Undergraduate">Undergraduate</option>
                  <option value="Graduate">Graduate</option>
                  <option value="Doctorate">Doctorate</option>
                  <option value="High School / Lyceum">High School / Lyceum</option>
                </select>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Year of Study *</label>
                <select
                  required
                  value={form.year}
                  onChange={(e) => handleChange('year', e.target.value)}
                  className="form-select"
                  style={{ margin: 0, width: '100%' }}
                >
                  <option value="Year 1">Year 1</option>
                  <option value="Year 2">Year 2</option>
                  <option value="Year 3">Year 3</option>
                  <option value="Year 4">Year 4</option>
                  <option value="Postgraduate">Postgraduate</option>
                  <option value="Foundation">Foundation</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Interests * (comma separated)</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Coding, Football, Music, Chess"
                  value={form.interests}
                  onChange={(e) => handleChange('interests', e.target.value)}
                  className={`form-input ${errors.interests ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Skills & Competencies * (comma separated)</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Leadership, Event Planning, Budgeting"
                  value={form.skills}
                  onChange={(e) => handleChange('skills', e.target.value)}
                  className={`form-input ${errors.skills ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
              </div>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Bio / About You *</label>
              <textarea
                required
                placeholder="Tell us about yourself, your background, achievements, and why you joined the Student Union..."
                value={form.bio}
                onChange={(e) => handleChange('bio', e.target.value)}
                className={`form-textarea ${errors.bio ? 'input-error' : ''}`}
                style={{ minHeight: '80px', margin: 0 }}
              />
            </div>
          </div>

          {/* SECTION 4: PROFILE PICTURE (MANDATORY) & SOCIAL LINKS */}
          <div>
            <h4 style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '0 0 16px', fontWeight: 700, letterSpacing: '0.5px' }}>
              4. Profile Picture (Mandatory) & Social Links
            </h4>

            {/* MANDATORY PROFILE PICTURE */}
            <div style={{ marginBottom: '20px', padding: '18px', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px' }}>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '12px' }}>
                Profile Picture * (Mandatory)
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '18px', flexWrap: 'wrap' }}>
                {/* Avatar Preview */}
                <div style={{ width: '72px', height: '72px', borderRadius: '50%', background: 'var(--bg-tertiary)', border: '2px dashed var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                  {form.avatar ? (
                    <img src={form.avatar} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <span style={{ fontSize: '1.8rem', color: 'var(--text-muted)' }}>👤</span>
                  )}
                </div>

                {/* Upload Button & URL Input */}
                <div style={{ flex: 1, minWidth: '240px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <label style={{ background: 'var(--gradient-primary)', color: '#ffffff', padding: '8px 16px', borderRadius: '8px', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px', boxShadow: '0 2px 8px rgba(156, 27, 47, 0.25)', transition: 'all 0.2s' }} className="hover-accent">
                      <span>📁 Upload Photo From Device</span>
                      <input type="file" accept="image/*" onChange={handleImageUpload} style={{ display: 'none' }} />
                    </label>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>OR paste Image URL below:</span>
                  </div>
                  <input
                    required
                    type="text"
                    placeholder="https://example.com/your-photo.jpg (or upload photo above)"
                    value={form.avatar}
                    onChange={(e) => handleChange('avatar', e.target.value)}
                    className={`form-input ${errors.avatar ? 'input-error' : ''}`}
                    style={{ margin: 0, width: '100%' }}
                  />
                  {errors.avatar && <span style={{ fontSize: '0.75rem', color: '#ef4444', fontWeight: 600 }}>{errors.avatar}</span>}
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>LinkedIn URL (Optional)</label>
                <input
                  type="url"
                  placeholder="https://linkedin.com/in/..."
                  value={form.socialLinkedin}
                  onChange={(e) => handleChange('socialLinkedin', e.target.value)}
                  className="form-input"
                  style={{ margin: 0 }}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Instagram URL (Optional)</label>
                <input
                  type="url"
                  placeholder="https://instagram.com/..."
                  value={form.socialInstagram}
                  onChange={(e) => handleChange('socialInstagram', e.target.value)}
                  className="form-input"
                  style={{ margin: 0 }}
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            style={{
              background: 'var(--gradient-primary)',
              color: '#ffffff',
              padding: '14px',
              borderRadius: '8px',
              fontWeight: 650,
              fontSize: '1rem',
              border: 'none',
              cursor: submitting ? 'not-allowed' : 'pointer',
              opacity: submitting ? 0.7 : 1,
              marginTop: '12px',
              boxShadow: '0 4px 12px rgba(156, 27, 47, 0.3)',
              transition: 'all 0.2s',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px'
            }}
          >
            {submitting ? 'Creating Account...' : 'Complete Mandatory Registration & Join'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: '24px', paddingTop: '20px', borderTop: '1px solid var(--border-subtle)', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
          Already registered?{' '}
          <Link to="/app" style={{ color: 'var(--accent-start)', fontWeight: 600, textDecoration: 'none' }}>
            Sign In to Workspace
          </Link>
        </div>

      </div>
    </div>
  );
}
