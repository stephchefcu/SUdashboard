import { FIELD_MAX } from '../../utils/profileLimits';
import { useState, useMemo } from 'react';
import { LuCheck, LuCamera } from 'react-icons/lu';
import { useSession, usePeople, useActions } from '../../context/DataContext';
import { toList, settingsOptions, compressImage, getMissingFields, socialLink } from '../../utils/helpers';
import TagInput from '../TagInput';
import ManagerPicker from './ManagerPicker';
import SignInEmailField from './SignInEmailField';
import Modal from '../Modal';
import { FormSection, Field, FieldRow, Avatar } from '../ui';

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
    <select required={required} value={value} onChange={(e) => onChange(e.target.value)} className="form-select">
      <option value="" disabled={emptyDisabled}>{emptyLabel}</option>
      {Array.from(new Set([value, ...options].filter(Boolean))).map((o) => (
        <option key={o} value={o}>{o}</option>
      ))}
    </select>
  );
}

/**
 * Edit profile — the same essentials as registration are required. Opened by
 * the member themselves or an admin; mounted fresh each time it opens.
 *
 * @param {{ member: Object, onClose: () => void, onSaved: () => void }} props
 */
export default function ProfileEditModal({ member, onClose, onSaved }) {
  const { currentUser } = useSession();
  const { members = [], departments = [], settings } = usePeople();
  const { saveMember } = useActions();
  const isAdmin = !!currentUser?.isAdmin;

  // The member as the form first saw it — read from the live list by exact id
  // only, so the form can never be filled from (and saved over) another member's
  // doc. It's also the base for a field-level save (see SaveOptions in
  // DataContext), so changes made elsewhere while the form is open (e.g. a
  // Telegram link) aren't overwritten.
  const [base] = useState(() => members.find((m) => m && m.id === member.id) || member);
  const [form, setForm] = useState(() => formFrom(base));
  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const input = (key) => ({ value: form[key], onChange: (e) => set(key, e.target.value), maxLength: FIELD_MAX[key] });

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
      set('avatar', await compressImage(file, 400, 0.7, { maxChars: 280000 }));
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
      { key: 'name', label: 'Full name' },
      { key: 'username', label: 'Username' },
      { key: 'telegram', label: 'Telegram' },
      ...(isAdmin ? [{ key: 'department', label: 'Department' }] : []),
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
      // Same for department (only an admin or the department's head moves people).
      // Kept as the form's base had it, so the field-level save writes nothing for it.
      delete updatedMember.department;
      if (Object.prototype.hasOwnProperty.call(base, 'department')) {
        updatedMember.department = base.department;
      }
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

  const isMine = member.id === currentUser?.id;
  return (
    <Modal isOpen onClose={() => !saving && onClose()} size="lg"
      title={isMine ? 'Edit your profile' : `Edit ${member.name || 'profile'}`}
      subtitle="Fields marked * are required; everything else is optional.">
      {/* noValidate: handleSave checks the required fields itself and shows
          what's missing next to Save. The browser's own bubbles appear on a
          field that may be scrolled far out of view, so a blocked save looked
          like a Save button that did nothing. */}
      <form onSubmit={handleSave} noValidate className="ui-form">
        <FormSection title="About you">
          <div className="ui-photo-row">
            <Avatar member={{ name: form.name, avatar: form.avatar }} size={64} />
            <div style={{ minWidth: 0 }}>
              <label className="btn-secondary" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <LuCamera aria-hidden="true" /> {form.avatar ? 'Change photo' : 'Add a photo'}
                <input type="file" accept="image/*" onChange={handleImageUpload} style={{ display: 'none' }} />
              </label>
              <div className="ui-field-hint">{avatarError ? <span style={{ color: 'var(--danger)', fontWeight: 600 }}>{avatarError}</span> : 'Helps teammates recognise you. Any phone photo works.'}</div>
            </div>
          </div>
          <FieldRow>
            <Field label="Full name" required><input required type="text" autoComplete="name" {...input('name')} className="form-input" /></Field>
            <Field label="Username" required><input required type="text" autoCapitalize="none" {...input('username')} className="form-input" /></Field>
          </FieldRow>
          <FieldRow>
            <Field label="Telegram" required><input type="text" placeholder="@username" autoCapitalize="none" {...input('telegram')} className="form-input" /></Field>
            <Field label="Phone" optional><input type="tel" autoComplete="tel" {...input('phone')} className="form-input" /></Field>
            <Field label="Birthday" optional hint="Only the day and month are ever shown."><input type="date" {...input('birthDate')} className="form-input" /></Field>
          </FieldRow>
        </FormSection>

        <FormSection title="Your role in the SU">
          <FieldRow>
            {/* A member's department decides what they see ("Your department"), so only
                an admin changes it here (the rules lock it on self-edits); a department's
                head moves people in Your department → Team. */}
            <Field label="Department" required={isAdmin} hint={isAdmin ? undefined : 'Changed by an admin or your department’s head.'}>
              {isAdmin
                ? <OptionSelect required value={form.department} options={departmentOptions} onChange={(v) => set('department', v)} emptyLabel="Choose a department" emptyDisabled />
                : <input type="text" className="form-input" value={form.department || 'No department yet'} disabled />}
            </Field>
            <Field label="Title / role" hint={isAdmin ? undefined : 'Set by an administrator.'}>
              <input type="text" {...input('role')} className="form-input" disabled={!isAdmin} title={isAdmin ? undefined : 'Only an admin can change your role'} />
            </Field>
          </FieldRow>
          <ManagerPicker member={member} value={form.reportsTo} onChange={(id) => set('reportsTo', id)} />
          <FieldRow>
            <Field label="City" optional>
              <OptionSelect value={form.city} options={cityOptions} onChange={(v) => set('city', v)} emptyLabel="Not set" />
            </Field>
            <Field label="Branch / campus" optional>
              <OptionSelect value={form.branch} options={branchOptions} onChange={(v) => set('branch', v)} emptyLabel="Not set" />
            </Field>
          </FieldRow>
        </FormSection>

        <FormSection title="Studies and interests">
          <FieldRow>
            <Field label="School / college" optional><input type="text" {...input('currentSchool')} className="form-input" /></Field>
            <Field label="Major / faculty" optional><input type="text" {...input('major')} className="form-input" /></Field>
          </FieldRow>
          <Field label="Dream university / ambition" optional><input type="text" {...input('dreamUniversity')} className="form-input" /></Field>
          <FieldRow>
            <Field label="Interests" optional>
              <TagInput value={form.interests} onChange={(next) => set('interests', next)} placeholder="e.g. Coding, Football" />
            </Field>
            <Field label="Skills" optional>
              <TagInput value={form.skills} onChange={(next) => set('skills', next)} placeholder="e.g. Design, Event planning" />
            </Field>
          </FieldRow>
        </FormSection>

        <FormSection title="Sign-in and links">
          <SignInEmailField memberId={member.id} email={form.email} onChanged={(email) => set('email', email)} />
          <FieldRow>
            <Field label="LinkedIn" optional>
              <input type="text" inputMode="url" autoCapitalize="none" placeholder="linkedin.com/in/yourname" {...input('socialLinkedin')} className="form-input" />
            </Field>
            <Field label="Instagram" optional>
              <input type="text" inputMode="url" autoCapitalize="none" placeholder="@yourhandle" {...input('socialInstagram')} className="form-input" />
            </Field>
          </FieldRow>
        </FormSection>

        <div className="ui-form-actions">
          {saveError && <span className="ui-field-error" role="alert" style={{ marginRight: 'auto', alignSelf: 'center', marginTop: 0 }}>{saveError}</span>}
          <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={saving} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <LuCheck aria-hidden="true" /> {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
