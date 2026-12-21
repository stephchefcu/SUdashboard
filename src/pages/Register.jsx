import { FIELD_MAX } from '../utils/profileLimits';
import { useState, useMemo, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { usePeople, useActions } from '../context/DataContext';
import { compressImage, snapToOption, socialLink, settingsOptions } from '../utils/helpers';
import TagInput from '../components/TagInput';
import { LuCheck, LuPlus, LuCamera } from 'react-icons/lu';
import { FormSection, Field, FieldRow, Avatar } from '../components/ui';

export default function Register() {
  const { departments = [], directory = [], settings = {} } = usePeople();
  const { register, checkPasswordPolicy, getMinPasswordLength } = useActions();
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
  const availableDepartments = useMemo(
    () => settingsOptions(settings, 'departments', departments.map((d) => d && (d.name || d.title))),
    [settings, departments]
  );

  const availableCities = useMemo(() => settingsOptions(settings, 'cities'), [settings]);
  const availableBranches = useMemo(() => settingsOptions(settings, 'branches'), [settings]);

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
    city: '',
    branch: '',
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
    if (!form.name.trim()) newErrors.name = 'Full name is required';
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
      // City and branch are optional: an empty choice stays empty ("Not set").
      const city = prev.city ? snapToOption(prev.city, availableCities) : '';
      const branch = prev.branch ? snapToOption(prev.branch, availableBranches) : '';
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
      const compressed = await compressImage(file, 400, 0.7, { maxChars: 280000 });
      handleChange('avatar', compressed);
    } catch (err) {
      console.error('Image compression error:', err);
      setErrors(prev => ({ ...prev, avatar: err?.message || 'Could not use this photo. Please try a different one.' }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!(await validate())) {
      // Let React paint the messages (and open "More about you" if needed), then
      // take the person to the first field that needs fixing.
      requestAnimationFrame(() => document.querySelector('.register-page [aria-invalid="true"]')?.focus());
      return;
    }

    setSubmitting(true);
    setErrors({});

    try {
      const skillsArray = Array.isArray(form.skills) ? form.skills : [];
      const interestsArray = Array.isArray(form.interests) ? form.interests : [];

      const additionalData = {
        username: form.username.trim(),
        name: form.name.trim(),
        telegram: form.telegram.trim(),
        department: form.department, // required — validate() refuses an empty one
        role: form.role.trim() || 'Member',
        reportsTo: form.reportsTo || null,
        phone: form.phone.trim(),
        birthDate: form.birthDate,
        city: form.city || '',
        branch: form.branch || '',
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

  const err = (k) => errors[k] || undefined;
  const invalid = (k) => (errors[k] ? { 'aria-invalid': true } : {});

  if (submitted) {
    return (
      <div className="register-page">
        <div className="ui-card ui-card-lg register-card" style={{ textAlign: 'center' }}>
          <div className="register-done-icon" aria-hidden="true"><LuCheck /></div>
          <h1 className="register-title">You're almost in!</h1>
          <p className="register-lead">Thanks for signing up! Your request to join the SU team is with the admins now.</p>
          <div className="ui-list-item" style={{ display: 'block', textAlign: 'left', margin: '20px 0 24px' }}>
            <div style={{ fontWeight: 700, marginBottom: '6px', color: 'var(--text-primary)' }}>What happens next?</div>
            <ul style={{ margin: 0, paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              <li>An admin reviews your request.</li>
              <li>You'll get an email when you're approved — with a link to connect Telegram, so you never miss a meeting or event.</li>
              <li>Then sign in with your email and password, and fill in the rest of your profile whenever you like.</li>
            </ul>
          </div>
          <Link to="/" className="btn-primary register-submit">Back to sign in</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="register-page">
      <div className="register-wrap">
        <Link to="/" className="ui-link register-back">&larr; Back to sign in</Link>
        <header style={{ textAlign: 'center' }}>
          <h1 className="register-title">Join the SU team</h1>
          <p className="register-lead">It takes a minute — just the essentials. An admin approves new members before they can sign in.</p>
        </header>

        {errors.general && <div className="ui-notice" role="alert" style={{ color: 'var(--danger)', background: 'var(--danger-bg)', borderColor: 'var(--danger-border)' }}>{errors.general}</div>}

        {/* noValidate: validate() checks every required field and shows the
            message next to it (and focuses the first one), instead of the
            browser's bubbles. */}
        <form onSubmit={handleSubmit} noValidate className="ui-form">
          {/* The only required part: what an admin needs to approve someone and
              what we need to reach them. Everything else is optional below and
              can be added later from the profile — a 3½-screen form of
              mandatory fields was where people gave up. */}
          <div className="ui-card ui-card-lg">
            <FormSection title="Your account">
              <FieldRow min={200}>
                <Field label="Full name" required error={err('name')}>
                  <input type="text" placeholder="Alex Rivera" autoComplete="name" value={form.name} onChange={(e) => handleChange('name', e.target.value)} maxLength={FIELD_MAX.name} className="form-input" {...invalid('name')} />
                </Field>
                <Field label="Email" required error={err('email')}>
                  <input type="email" placeholder="alex@university.edu" autoComplete="email" value={form.email} onChange={(e) => handleChange('email', e.target.value)} className="form-input" {...invalid('email')} />
                </Field>
              </FieldRow>
              <FieldRow min={200}>
                <Field label="Password" required error={err('password')} hint={minPwLength ? `At least ${minPwLength} characters.` : undefined}>
                  <input type="password" autoComplete="new-password" value={form.password} onChange={(e) => handleChange('password', e.target.value)} className="form-input" {...invalid('password')} />
                </Field>
                <Field label="Confirm password" required error={err('confirmPassword')}>
                  <input type="password" autoComplete="new-password" value={form.confirmPassword} onChange={(e) => handleChange('confirmPassword', e.target.value)} className="form-input" {...invalid('confirmPassword')} />
                </Field>
              </FieldRow>
              <FieldRow min={200}>
                <Field label="Department" required error={err('department')}>
                  <select value={form.department} onChange={(e) => handleChange('department', e.target.value)} className="form-select" {...invalid('department')}>
                    {availableDepartments.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </Field>
                <Field label="Telegram username" required error={err('telegram')} hint="Reminders and invites come through the SU bot.">
                  <input type="text" placeholder="@username" autoCapitalize="none" value={form.telegram} onChange={(e) => handleChange('telegram', e.target.value)} maxLength={FIELD_MAX.telegram} className="form-input" {...invalid('telegram')} />
                </Field>
              </FieldRow>
              <Field label="Who's your lead?" optional hint="An admin can set this later.">
                {selectedManager ? (
                  <div className="ui-list-item">
                    <span style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <Avatar member={selectedManager} size={32} />
                      <span className="ui-row-main">
                        <span className="ui-row-title">{selectedManager.name}</span>
                        <span className="ui-row-sub">{selectedManager.role || 'Member'} · {selectedManager.department || 'General'}</span>
                      </span>
                    </span>
                    <button type="button" className="ui-link" onClick={() => handleChange('reportsTo', null)}>Change</button>
                  </div>
                ) : (
                  <div style={{ position: 'relative' }}>
                    <input type="text" placeholder="Search by name, role or department" value={managerSearch}
                      onChange={(e) => { setManagerSearch(e.target.value); setShowManagerDropdown(true); }}
                      onFocus={() => setShowManagerDropdown(true)}
                      onBlur={() => setTimeout(() => setShowManagerDropdown(false), 250)}
                      className="form-input" />
                    {showManagerDropdown && (
                      <div className="ui-dropdown">
                        <button type="button" className="ui-dropdown-item" onClick={() => { handleChange('reportsTo', null); setShowManagerDropdown(false); setManagerSearch(''); }}>
                          <span className="ui-row-main"><span className="ui-row-title">Nobody — I report to the board</span></span>
                        </button>
                        {filteredManagers.map((m) => (
                          <button type="button" key={m.id} className="ui-dropdown-item" onClick={() => { handleChange('reportsTo', m.id); setShowManagerDropdown(false); setManagerSearch(''); }}>
                            <Avatar member={m} size={28} />
                            <span className="ui-row-main">
                              <span className="ui-row-title">{m.name}</span>
                              <span className="ui-row-sub">{m.role || 'Member'} · {m.department || 'General'}</span>
                            </span>
                          </button>
                        ))}
                        {filteredManagers.length === 0 && <div className="ui-empty" style={{ padding: '10px' }}>No one matches “{managerSearch}”.</div>}
                      </div>
                    )}
                  </div>
                )}
              </Field>
            </FormSection>
          </div>

          {/* Optional details, collapsed by default */}
          {!showMore ? (
            <button type="button" className="ui-more-details" onClick={() => setShowMore(true)} aria-expanded={false}>
              <LuPlus aria-hidden="true" /> More about you <span className="ui-optional"> — optional, you can add this later from your profile</span>
            </button>
          ) : (
            <div className="ui-card ui-card-lg">
              <div className="ui-form">
                <FormSection title="About you">
                  <div className="ui-photo-row">
                    <Avatar member={{ name: form.name, avatar: form.avatar }} size={64} />
                    <div style={{ minWidth: 0 }}>
                      <label className="btn-secondary" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <LuCamera aria-hidden="true" /> {form.avatar ? 'Change photo' : 'Add a photo'}
                        <input type="file" accept="image/*" onChange={handleImageUpload} style={{ display: 'none' }} />
                      </label>
                      <div className="ui-field-hint">{errors.avatar ? <span style={{ color: 'var(--danger)', fontWeight: 600 }}>{errors.avatar}</span> : 'Any phone photo works.'}</div>
                    </div>
                  </div>
                  <FieldRow min={200}>
                    <Field label="Username" optional error={err('username')} hint="Leave blank and we'll make one from your email.">
                      <input type="text" placeholder="alexrivera" autoCapitalize="none" value={form.username} onChange={(e) => handleChange('username', e.target.value)} maxLength={FIELD_MAX.username} className="form-input" {...invalid('username')} />
                    </Field>
                    <Field label="Title / role" optional>
                      <input type="text" placeholder="e.g. Events officer" value={form.role} onChange={(e) => handleChange('role', e.target.value)} className="form-input" />
                    </Field>
                  </FieldRow>
                  <FieldRow min={200}>
                    <Field label="Phone" optional>
                      <input type="tel" placeholder="+998 90 000 0000" autoComplete="tel" value={form.phone} onChange={(e) => handleChange('phone', e.target.value)} maxLength={FIELD_MAX.phone} className="form-input" />
                    </Field>
                    <Field label="Birthday" optional hint="Only the day and month are ever shown.">
                      <input type="date" value={form.birthDate} onChange={(e) => handleChange('birthDate', e.target.value)} className="form-input" />
                    </Field>
                  </FieldRow>
                  <FieldRow min={200}>
                    <Field label="City" optional>
                      <select value={form.city} onChange={(e) => handleChange('city', e.target.value)} className="form-select">
                        <option value="">Not set</option>
                        {availableCities.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </Field>
                    <Field label="Branch / campus" optional>
                      <select value={form.branch} onChange={(e) => handleChange('branch', e.target.value)} className="form-select">
                        <option value="">Not set</option>
                        {availableBranches.map((b) => <option key={b} value={b}>{b}</option>)}
                      </select>
                    </Field>
                  </FieldRow>
                </FormSection>
                <FormSection title="Studies and interests">
                  <FieldRow min={200}>
                    <Field label="School / college" optional>
                      <input type="text" placeholder="e.g. WIUT" value={form.currentSchool} onChange={(e) => handleChange('currentSchool', e.target.value)} maxLength={FIELD_MAX.currentSchool} className="form-input" />
                    </Field>
                    <Field label="Major / faculty" optional>
                      <input type="text" placeholder="e.g. Economics" value={form.major} onChange={(e) => handleChange('major', e.target.value)} maxLength={FIELD_MAX.major} className="form-input" />
                    </Field>
                  </FieldRow>
                  <Field label="Dream university / ambition" optional>
                    <input type="text" value={form.dreamUniversity} onChange={(e) => handleChange('dreamUniversity', e.target.value)} maxLength={FIELD_MAX.dreamUniversity} className="form-input" />
                  </Field>
                  <FieldRow min={200}>
                    <Field label="Interests" optional>
                      <TagInput value={form.interests} onChange={(next) => handleChange('interests', next)} placeholder="e.g. Coding, Football" error={!!errors.interests} />
                    </Field>
                    <Field label="Skills" optional>
                      <TagInput value={form.skills} onChange={(next) => handleChange('skills', next)} placeholder="e.g. Design, Event planning" error={!!errors.skills} />
                    </Field>
                  </FieldRow>
                </FormSection>
                <FormSection title="Links">
                  <FieldRow min={200}>
                    <Field label="LinkedIn" optional>
                      <input type="text" inputMode="url" autoCapitalize="none" placeholder="linkedin.com/in/yourname" value={form.socialLinkedin} onChange={(e) => handleChange('socialLinkedin', e.target.value)} maxLength={FIELD_MAX.socialLinkedin} className="form-input" />
                    </Field>
                    <Field label="Instagram" optional>
                      <input type="text" inputMode="url" autoCapitalize="none" placeholder="@yourhandle" value={form.socialInstagram} onChange={(e) => handleChange('socialInstagram', e.target.value)} maxLength={FIELD_MAX.socialInstagram} className="form-input" />
                    </Field>
                  </FieldRow>
                </FormSection>
              </div>
            </div>
          )}

          <button type="submit" className="btn-primary register-submit" disabled={submitting}>
            {submitting ? 'Creating your account…' : 'Join the SU team'}
          </button>
        </form>

        <p className="register-footer">Already registered? <Link to="/" className="ui-link" style={{ fontSize: 'inherit' }}>Sign in</Link></p>
      </div>
    </div>
  );
}
