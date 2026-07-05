import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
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
    department: 'Events',
    role: 'Member',
    city: '',
    branch: 'Main Campus',
    currentSchool: '',
    dreamUniversity: '',
    major: '',
    faculty: '',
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
    if (!form.department) newErrors.department = 'Department is required';
    if (!form.role.trim()) newErrors.role = 'Role is required';
    if (!form.city.trim()) newErrors.city = 'City is required';
    if (!form.branch.trim()) newErrors.branch = 'Branch/Campus is required';
    if (!form.currentSchool.trim()) newErrors.currentSchool = 'Current school is required';
    if (!form.dreamUniversity.trim()) newErrors.dreamUniversity = 'Dream university is required';
    if (!form.major.trim()) newErrors.major = 'Major is required';
    if (!form.faculty.trim()) newErrors.faculty = 'Faculty is required';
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
        city: form.city.trim(),
        branch: form.branch.trim(),
        currentSchool: form.currentSchool.trim(),
        dreamUniversity: form.dreamUniversity.trim(),
        major: form.major.trim(),
        faculty: form.faculty.trim(),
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
    <div style={{ padding: '48px 24px', minHeight: '100vh', background: '#f8fafc', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ maxWidth: '1080px', width: '100%' }}>
        
        {/* Back Link */}
        <div style={{ marginBottom: '32px' }}>
          <Link to="/" style={{ color: '#64748b', textDecoration: 'none', fontSize: '0.9rem', fontWeight: 600, transition: 'color 0.2s' }}>
            &larr; Back to Portal Login
          </Link>
        </div>

        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <div style={{ marginBottom: '16px' }}>
            <img src="/logo.png" alt="Logo" style={{ width: '56px', height: '56px', objectFit: 'contain' }} />
          </div>
          <h1 style={{ fontSize: '2.2rem', fontWeight: 800, color: '#0f172a', marginBottom: '8px', letterSpacing: '-0.02em', fontFamily: 'var(--font-heading)' }}>
            Member Registration
          </h1>
          <p style={{ color: '#64748b', fontSize: '1rem' }}>
            Complete all mandatory fields below to create your official Student Union account.
          </p>
        </div>

        {errors.general && (
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#9c1b2f', padding: '16px 20px', borderRadius: '12px', fontSize: '0.9rem', fontWeight: 600, marginBottom: '28px' }}>
            {errors.general}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          
          {/* 4 Minimalistic Sections going two in a row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '24px', marginBottom: '32px' }}>
            
            {/* SECTION 1: IDENTITY & CONTACT */}
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '20px', padding: '32px', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid #f1f5f9', paddingBottom: '14px', margin: 0, fontFamily: 'var(--font-heading)' }}>
                1. Identity &amp; Contact (Required)
              </h3>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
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

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Phone Number *</label>
                  <input
                    required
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
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Birth Date *</label>
                  <input
                    required
                    type="date"
                    value={form.birthDate}
                    onChange={(e) => handleChange('birthDate', e.target.value)}
                    className={`form-input ${errors.birthDate ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                  {errors.birthDate && <span style={{ fontSize: '0.75rem', color: '#9c1b2f', marginTop: '4px', display: 'block', fontWeight: 600 }}>{errors.birthDate}</span>}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Password * (Min 6 chars)</label>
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
            </div>

            {/* SECTION 2: UNION ASSIGNMENT & LOCATION */}
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '20px', padding: '32px', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid #f1f5f9', paddingBottom: '14px', margin: 0, fontFamily: 'var(--font-heading)' }}>
                2. Union Assignment &amp; Location (Required)
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Department *</label>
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
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Union Title / Role *</label>
                  <input
                    required
                    type="text"
                    placeholder="Events Officer / Member"
                    value={form.role}
                    onChange={(e) => handleChange('role', e.target.value)}
                    className={`form-input ${errors.role ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>City *</label>
                  <input
                    required
                    type="text"
                    placeholder="Tashkent"
                    value={form.city}
                    onChange={(e) => handleChange('city', e.target.value)}
                    className={`form-input ${errors.city ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Branch / Campus *</label>
                  <input
                    required
                    type="text"
                    placeholder="Main Campus"
                    value={form.branch}
                    onChange={(e) => handleChange('branch', e.target.value)}
                    className={`form-input ${errors.branch ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                </div>
              </div>
            </div>

            {/* SECTION 3: ACADEMIC & PERSONAL BACKGROUND */}
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '20px', padding: '32px', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid #f1f5f9', paddingBottom: '14px', margin: 0, fontFamily: 'var(--font-heading)' }}>
                3. Academic &amp; Personal Background (Required)
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Current School / College *</label>
                  <input
                    required
                    type="text"
                    placeholder="Academic Lyceum / WIUT"
                    value={form.currentSchool}
                    onChange={(e) => handleChange('currentSchool', e.target.value)}
                    className={`form-input ${errors.currentSchool ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Dream University / Ambition *</label>
                  <input
                    required
                    type="text"
                    placeholder="Oxford / Cambridge / Harvard"
                    value={form.dreamUniversity}
                    onChange={(e) => handleChange('dreamUniversity', e.target.value)}
                    className={`form-input ${errors.dreamUniversity ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Faculty / School *</label>
                  <input
                    required
                    type="text"
                    placeholder="Business / IT"
                    value={form.faculty}
                    onChange={(e) => handleChange('faculty', e.target.value)}
                    className={`form-input ${errors.faculty ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Major / Field of Study *</label>
                  <input
                    required
                    type="text"
                    placeholder="Economics"
                    value={form.major}
                    onChange={(e) => handleChange('major', e.target.value)}
                    className={`form-input ${errors.major ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Interests * (comma separated)</label>
                  <input
                    required
                    type="text"
                    placeholder="Coding, Football, Music, Chess"
                    value={form.interests}
                    onChange={(e) => handleChange('interests', e.target.value)}
                    className={`form-input ${errors.interests ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Skills &amp; Competencies *</label>
                  <input
                    required
                    type="text"
                    placeholder="Leadership, Event Planning"
                    value={form.skills}
                    onChange={(e) => handleChange('skills', e.target.value)}
                    className={`form-input ${errors.skills ? 'input-error' : ''}`}
                    style={{ margin: 0 }}
                  />
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Bio / About You *</label>
                <textarea
                  required
                  placeholder="Tell us about yourself, your background, and achievements..."
                  value={form.bio}
                  onChange={(e) => handleChange('bio', e.target.value)}
                  className={`form-textarea ${errors.bio ? 'input-error' : ''}`}
                  style={{ minHeight: '74px', margin: 0 }}
                />
              </div>
            </div>

            {/* SECTION 4: PROFILE PICTURE & SOCIAL LINKS */}
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '20px', padding: '32px', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#9c1b2f', borderBottom: '1px solid #f1f5f9', paddingBottom: '14px', margin: 0, fontFamily: 'var(--font-heading)' }}>
                4. Profile Picture &amp; Social Links
              </h3>

              {/* MANDATORY PROFILE PICTURE */}
              <div style={{ padding: '16px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px' }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#0f172a', marginBottom: '12px' }}>
                  Profile Picture * (Mandatory)
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                  <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: '#f1f5f9', border: '1px solid #cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0, fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>
                    {form.avatar ? (
                      <img src={form.avatar} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      'No Photo'
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: '220px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <label style={{ background: '#9c1b2f', color: '#ffffff', padding: '8px 16px', borderRadius: '8px', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', display: 'inline-block', transition: 'all 0.2s' }}>
                        Upload Photo From Device
                        <input type="file" accept="image/*" onChange={handleImageUpload} style={{ display: 'none' }} />
                      </label>
                      <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 500 }}>OR paste URL:</span>
                    </div>
                    <input
                      required
                      type="text"
                      placeholder="https://example.com/photo.jpg"
                      value={form.avatar}
                      onChange={(e) => handleChange('avatar', e.target.value)}
                      className={`form-input ${errors.avatar ? 'input-error' : ''}`}
                      style={{ margin: 0, width: '100%' }}
                    />
                    {errors.avatar && <span style={{ fontSize: '0.75rem', color: '#9c1b2f', fontWeight: 600 }}>{errors.avatar}</span>}
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>LinkedIn URL (Optional)</label>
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
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>Instagram URL (Optional)</label>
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

          </div>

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
            {submitting ? 'Creating Account...' : 'Complete Mandatory Registration & Join'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: '28px', paddingTop: '24px', borderTop: '1px solid #e2e8f0', fontSize: '0.95rem', color: '#64748b' }}>
          Already registered?{' '}
          <Link to="/" style={{ color: '#9c1b2f', fontWeight: 700, textDecoration: 'none' }}>
            Sign In to Workspace
          </Link>
        </div>

      </div>
    </div>
  );
}
