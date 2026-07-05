import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { LuUserPlus, LuCheck, LuBadgeAlert, LuArrowLeft, LuSparkles } from 'react-icons/lu';
import { useData } from '../context/DataContext';

export default function Register() {
  const { departments = [], register } = useData();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    department: 'Events',
    phone: '',
    faculty: '',
    bio: '',
    skills: '',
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
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleChange = (field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: null }));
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

      const additionalData = {
        name: form.name.trim(),
        department: form.department,
        phone: form.phone.trim(),
        faculty: form.faculty.trim(),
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
      <div className="admin-login-card glass-panel" style={{ maxWidth: '560px', width: '100%', padding: '36px 40px', borderRadius: '16px', boxShadow: '0 12px 40px rgba(0,0,0,0.1)' }}>
        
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

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* SECTION 1: REQUIRED FIELDS */}
          <div>
            <h4 style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '0 0 16px', fontWeight: 700, letterSpacing: '0.5px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <LuSparkles style={{ color: 'var(--accent-start)' }} /> Required Information
            </h4>
            
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Full Name *</label>
                <input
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
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Department *</label>
                <select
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
                      <option value="Events">Events</option>
                      <option value="Academic">Academic</option>
                      <option value="PR & Marketing">PR & Marketing</option>
                      <option value="Finance">Finance</option>
                      <option value="General">General</option>
                    </>
                  )}
                </select>
                {errors.department && <span style={{ fontSize: '0.75rem', color: '#ef4444', marginTop: '4px', display: 'block', fontWeight: 500 }}>{errors.department}</span>}
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Faculty / School *</label>
                <input
                  type="text"
                  placeholder="e.g. Engineering"
                  value={form.faculty}
                  onChange={(e) => handleChange('faculty', e.target.value)}
                  className={`form-input ${errors.faculty ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
                {errors.faculty && <span style={{ fontSize: '0.75rem', color: '#ef4444', marginTop: '4px', display: 'block', fontWeight: 500 }}>{errors.faculty}</span>}
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Phone Number *</label>
                <input
                  type="text"
                  placeholder="+1 (555) 000-0000"
                  value={form.phone}
                  onChange={(e) => handleChange('phone', e.target.value)}
                  className={`form-input ${errors.phone ? 'input-error' : ''}`}
                  style={{ margin: 0 }}
                />
                {errors.phone && <span style={{ fontSize: '0.75rem', color: '#ef4444', marginTop: '4px', display: 'block', fontWeight: 500 }}>{errors.phone}</span>}
              </div>
            </div>
          </div>

          {/* SECTION 2: OPTIONAL FIELDS */}
          <div style={{ marginTop: '8px' }}>
            <h4 style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '0 0 16px', fontWeight: 700, letterSpacing: '0.5px' }}>
              Optional Profile Details
            </h4>

            <div className="form-group" style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Bio / About You</label>
              <textarea
                placeholder="Tell us a bit about yourself, your goals, and why you joined the Student Union..."
                value={form.bio}
                onChange={(e) => handleChange('bio', e.target.value)}
                className="form-textarea"
                style={{ minHeight: '80px', margin: 0 }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Skills (comma separated)</label>
                <input
                  type="text"
                  placeholder="Leadership, Design, Budgeting"
                  value={form.skills}
                  onChange={(e) => handleChange('skills', e.target.value)}
                  className="form-input"
                  style={{ margin: 0 }}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Avatar Image URL (optional)</label>
                <input
                  type="url"
                  placeholder="https://example.com/photo.jpg"
                  value={form.avatar}
                  onChange={(e) => handleChange('avatar', e.target.value)}
                  className="form-input"
                  style={{ margin: 0 }}
                />
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>Leave blank to use your name initials badge</span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>LinkedIn URL</label>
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
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Instagram URL</label>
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
            {submitting ? 'Creating Account...' : 'Complete Registration & Join'}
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
