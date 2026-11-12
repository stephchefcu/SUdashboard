import { useState, useMemo } from 'react';
import { LuX, LuCheck } from 'react-icons/lu';
import { useData } from '../../context/DataContext';
import { toList, settingsOptions, compressImage, getMissingFields, socialLink } from '../../utils/helpers';
import TagInput from '../TagInput';
import ManagerPicker from './ManagerPicker';
import SignInEmailField from './SignInEmailField';
import { EditSection, FormPair, FormField, Hint } from './profileUi';

// The form's fields, filled from the member doc as it is right now.
const formFrom = (m) => ({
  name: m.name || '',
  username: m.username || '',
  email: m.email || '',
  telegram: m.telegram || '',
  phone: m.phone || '',
  birthDate: m.birthDate || '',
  // Required: a member without one is asked to choose, not given the first in the list.
  department: m.department || '',
  role: m.role || '',
  reportsTo: m.reportsTo || null,
  // Optional fields: an unset one stays unset ("Not set"), never a guess.
  city: m.city || '',
  branch: m.branch || '',
  currentSchool: m.currentSchool || '',
  dreamUniversity: m.dreamUniversity || '',
  major: m.major || m.faculty || '',
  skills: toList(m.skills),
  interests: toList(m.interests),
  avatar: m.avatar || '',
  socialLinkedin: m.socialLinks?.linkedin || m.linkedin || '',
  socialInstagram: m.socialLinks?.instagram || m.instagram || '',
});

/** A select of Settings-driven options that always includes the current value. */
function OptionSelect({ value, options, onChange, emptyLabel, emptyDisabled = false, required = false }) {
  return (
    <select required={required} value={value} onChange={(e) => onChange(e.target.value)} className="form-select" style={{ margin: 0, width: '100%' }}>
      <option value="" disabled={emptyDisabled}>{emptyLabel}</option>
      {Array.from(new Set([value, ...options].filter(Boolean))).map((o) => (
        <option key={o} value={o}>{o}</option>
      ))}
    </select>
  );
}

/**
 * "Edit Member Profile" — the same four sections as registration. Opened by the
 * member themselves or an admin; mounted fresh each time it opens.
 *
 * @param {{ member: Object, onClose: () => void, onSaved: () => void }} props
 */
export default function ProfileEditModal({ member, onClose, onSaved }) {
  const { members = [], departments = [], settings, currentUser, saveMember } = useData();
  const isAdmin = !!currentUser?.isAdmin;

  // The member as the form first saw it — read from the live list by exact id
  // only, so the form can never be filled from (and saved over) another member's
  // doc. It's also the base for a field-level save (see SaveOptions in
  // DataContext), so changes made elsewhere while the form is open (e.g. a
  // Telegram link) aren't overwritten.
  const [base] = useState(() => members.find((m) => m && m.id === member.id) || member);
  const [form, setForm] = useState(() => formFrom(base));
  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const input = (key) => ({ value: form[key], onChange: (e) => set(key, e.target.value) });

  const [avatarError, setAvatarError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Dropdown choices come from Settings plus what members already use — never a built-in list.
  const departmentOptions = useMemo(() => settingsOptions(settings, 'departments', [
    ...departments.map((d) => d && (d.name || d.title)),
    ...members.map((m) => m && m.department),
  ]), [settings, departments, members]);
  const cityOptions = useMemo(() => settingsOptions(settings, 'cities', members.map((m) => m && m.city)), [settings, members]);
  const branchOptions = useMemo(() => settingsOptions(settings, 'branches', members.map((m) => m && m.branch)), [settings, members]);

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so picking the same file again after an error retries
    if (!file) return;
    setAvatarError('');
    try {
      set('avatar', await compressImage(file, 400, 0.7));
    } catch (err) {
      console.error('Image compression error:', err);
      setAvatarError(err?.message || 'Could not use this photo. Please try a different one.');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();

    // Same essentials as registration — everything else is optional, so a
    // member who joined with the short form can still save a partial profile.
    // Checked here (not via native `required`) so tag inputs and selects are
    // covered too. Email is left out: it's the read-only sign-in address, and
    // blocking on a value the user can't edit would trap anyone whose stored
    // email is legacy/malformed.
    const missing = getMissingFields(form, [
      { key: 'name', label: 'Full Name' },
      { key: 'username', label: 'Username' },
      { key: 'telegram', label: 'Telegram' },
      { key: 'department', label: 'Department' },
    ]);
    if (missing.length > 0) {
      setSaveError(`Please fill in: ${missing.join(', ')}.`);
      return;
    }

    const updatedMember = {
      ...member,
      ...form,
      id: member.id,
      faculty: form.major, // Keep synchronized
      socialLinks: {
        linkedin: socialLink('linkedin', form.socialLinkedin),
        instagram: socialLink('instagram', form.socialInstagram),
      },
    };
    // Form-only keys — the links are stored under socialLinks.
    delete updatedMember.socialLinkedin;
    delete updatedMember.socialInstagram;

    // reportsTo (who approves this member's proposals) is admin-managed org
    // structure — the rules reject a non-admin write that touches it. Preserve
    // the stored value byte-for-byte (including its absence) so a self-edit
    // never trips that rule.
    if (!isAdmin) {
      delete updatedMember.reportsTo;
      if (Object.prototype.hasOwnProperty.call(member, 'reportsTo')) {
        updatedMember.reportsTo = member.reportsTo;
      }
    }

    setSaveError('');
    setSaving(true);
    try {
      if (saveMember) await saveMember(updatedMember, { base });
      onSaved();
    } catch (err) {
      console.error('Failed to save profile:', err);
      setSaveError(err.message || 'Failed to save changes. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: '1080px', maxHeight: '92vh', overflowY: 'auto', background: 'var(--bg-card)', borderRadius: '24px', padding: '36px', border: '1px solid var(--border-subtle)', boxShadow: '0 25px 60px rgba(0,0,0,0.3)', color: 'var(--text-primary)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '28px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '18px' }}>
          <div>
            <h2 style={{ fontSize: '1.8rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)', fontFamily: 'var(--font-heading)' }}>
              Edit Member Profile
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', margin: '4px 0 0 0' }}>
              Update official Student Union database information
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: '1.6rem', color: 'var(--text-muted)', cursor: 'pointer' }}>
            <LuX />
          </button>
        </div>

        {/* noValidate: handleSave checks the required fields itself and shows
            what's missing next to Save. The browser's own bubbles appear on a
            field that may be scrolled far out of view, so a blocked save looked
            like a Save button that did nothing. */}
        <form onSubmit={handleSave} noValidate>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))', gap: '24px', marginBottom: '32px' }}>

            <EditSection title={<>1. Identity &amp; Contact</>}>
              <FormPair>
                <FormField label="Full Name *"><input required type="text" {...input('name')} className="form-input" style={{ margin: 0 }} /></FormField>
                <FormField label="Username *"><input required type="text" {...input('username')} className="form-input" style={{ margin: 0 }} /></FormField>
              </FormPair>
              <FormPair>
                <SignInEmailField memberId={member.id} email={form.email} onChanged={(email) => set('email', email)} />
                <FormField label="Telegram *"><input type="text" placeholder="@username" {...input('telegram')} className="form-input" style={{ margin: 0 }} /></FormField>
              </FormPair>
              <FormPair>
                <FormField label="Phone Number" optional><input type="text" {...input('phone')} className="form-input" style={{ margin: 0 }} /></FormField>
                <FormField label="Birth Date" optional><input type="date" {...input('birthDate')} className="form-input" style={{ margin: 0 }} /></FormField>
              </FormPair>
            </EditSection>

            <EditSection title={<>2. Union Assignment &amp; Location</>}>
              <FormPair>
                <FormField label="Department *">
                  <OptionSelect required value={form.department} options={departmentOptions} onChange={(v) => set('department', v)} emptyLabel="Choose a department" emptyDisabled />
                </FormField>
                <FormField label="Union Title / Role" optional>
                  <input
                    type="text"
                    {...input('role')}
                    className="form-input"
                    style={{ margin: 0, ...(isAdmin ? {} : { background: 'var(--bg-secondary)', cursor: 'not-allowed' }) }}
                    disabled={!isAdmin}
                    title={isAdmin ? undefined : 'Only an admin can change your role'}
                  />
                  {!isAdmin && <Hint>Set by an administrator.</Hint>}
                </FormField>
              </FormPair>
              <ManagerPicker member={member} value={form.reportsTo} onChange={(id) => set('reportsTo', id)} />
              <FormPair>
                <FormField label="City" optional>
                  <OptionSelect value={form.city} options={cityOptions} onChange={(v) => set('city', v)} emptyLabel="Not set" />
                </FormField>
                <FormField label="Branch / Campus" optional>
                  <OptionSelect value={form.branch} options={branchOptions} onChange={(v) => set('branch', v)} emptyLabel="Not set" />
                </FormField>
              </FormPair>
            </EditSection>

            <EditSection title={<>3. Academic &amp; Personal Background</>}>
              <FormPair>
                <FormField label="Current School / College" optional><input type="text" {...input('currentSchool')} className="form-input" style={{ margin: 0 }} /></FormField>
                <FormField label="Dream University / Ambition" optional><input type="text" {...input('dreamUniversity')} className="form-input" style={{ margin: 0 }} /></FormField>
              </FormPair>
              <FormField label="Major / Faculty" optional><input type="text" {...input('major')} className="form-input" style={{ margin: 0 }} /></FormField>
              <FormPair>
                <FormField label="Interests" optional>
                  <TagInput value={form.interests} onChange={(next) => set('interests', next)} placeholder="e.g. Coding, Football, Music" />
                </FormField>
                <FormField label={<>Skills &amp; Competencies</>} optional>
                  <TagInput value={form.skills} onChange={(next) => set('skills', next)} placeholder="e.g. Leadership, Event Planning" />
                </FormField>
              </FormPair>
            </EditSection>

            <EditSection title={<>4. Profile Picture &amp; Social Links</>}>
              <div style={{ padding: '20px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '12px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '14px' }}>
                  Profile Picture *
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '18px', flexWrap: 'wrap' }}>
                  <div style={{ width: '72px', height: '72px', borderRadius: '50%', background: 'var(--bg-tertiary)', border: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0, fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                    {form.avatar ? <img src={form.avatar} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : 'No Photo'}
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
              <FormPair>
                <FormField label="LinkedIn (optional)">
                  <input type="text" inputMode="url" autoCapitalize="none" placeholder="linkedin.com/in/yourname" {...input('socialLinkedin')} className="form-input" style={{ margin: 0 }} />
                </FormField>
                <FormField label="Instagram (optional)">
                  <input type="text" inputMode="url" autoCapitalize="none" placeholder="@yourhandle" {...input('socialInstagram')} className="form-input" style={{ margin: 0 }} />
                </FormField>
              </FormPair>
            </EditSection>

          </div>

          {saveError && (
            <p style={{ color: '#ef4444', fontSize: '0.85rem', fontWeight: 600, textAlign: 'right', margin: '0 0 12px' }}>{saveError}</p>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '14px', borderTop: '1px solid var(--border-subtle)', paddingTop: '24px' }}>
            <button type="button" onClick={onClose} disabled={saving}
              style={{ padding: '12px 24px', borderRadius: '12px', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)', fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', fontSize: '0.95rem' }}>
              Cancel
            </button>
            <button type="submit" disabled={saving}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 32px', borderRadius: '12px', background: '#9c1b2f', color: '#ffffff', border: 'none', fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', fontSize: '0.95rem', opacity: saving ? 0.75 : 1, boxShadow: '0 4px 16px rgba(156, 27, 47, 0.3)' }}>
              <LuCheck size={18} /> {saving ? 'Saving…' : 'Save Profile Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
