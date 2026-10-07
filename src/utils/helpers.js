/**
 * Shared utility functions and design system constants for SU Dashboard.
 * Fixes WARN-02 (Duplicated utilities) and WARN-07 (Identical category colors).
 */

export const getInitials = (name) => {
  if (!name) return '??';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

export const formatDate = (dateStr, options = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', options);
};

export const formatDateTime = (dateStr) => {
  return formatDate(dateStr, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const generateId = (prefix = 'id') => `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

/**
 * Normalize a field that may be a comma-separated string or an array into a
 * clean array of trimmed, non-empty strings. Used for interests/skills, which
 * arrive as arrays from registration but as comma strings from admin edits.
 */
export const toList = (v) => (
  Array.isArray(v)
    ? v.filter(Boolean)
    : (typeof v === 'string' && v.trim() ? v.split(',').map((s) => s.trim()).filter(Boolean) : [])
);

/**
 * Spread onto a non-button element (div/span) that acts as a button so it is
 * keyboard-operable and announced correctly: adds button role, focusability and
 * Enter/Space activation.  <div {...clickable(() => navigate(to))}>…</div>
 */
export const clickable = (onClick) => ({
  role: 'button',
  tabIndex: 0,
  onClick,
  onKeyDown: (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick?.(e);
    }
  },
});

/** Basic email shape check (trims first). Shared by the registration and edit forms. */
export const isValidEmail = (email) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typeof email === 'string' ? email.trim() : '');

// NOTE: there is deliberately no MIN_PASSWORD_LENGTH constant here. Password
// rules live in the Firebase console (Authentication → Password policy) and are
// read at runtime via checkPasswordPolicy()/getMinPasswordLength() in
// firebase/auth.js, so the UI can never contradict what the server enforces.

/**
 * Given a values object and a list of `{ key, label }` required fields, return
 * the labels of the ones that are blank (empty string / null / whitespace, or an
 * empty array). Pure so the member/profile mandatory-field checks are testable
 * and identical across the registration, profile-edit and admin Team forms.
 */
export const getMissingFields = (values = {}, fields = []) => {
  const isBlank = (v) => {
    if (Array.isArray(v)) return v.length === 0;
    return typeof v === 'string' ? v.trim() === '' : v == null;
  };
  return fields.filter(({ key }) => isBlank(values[key])).map(({ label }) => label);
};

/**
 * Return `value` if it is one of `options`, otherwise fall back to the first
 * option. Guards the controlled-<select> trap: a value that isn't among the
 * <option>s is silently kept in state while the browser shows the first option,
 * which previously caused registrations to save a default the user never picked.
 */
export const snapToOption = (value, options) => {
  if (!Array.isArray(options) || options.length === 0) return value;
  return options.includes(value) ? value : options[0];
};

/**
 * Group meetings by calendar day for an agenda-style view. Returns an array of
 * { key, label, relative, time, isPast, list } groups: upcoming days first
 * (Today at the top, ascending), then past days (descending). Meetings within a
 * day are ordered by start time. Pure so the grouping can be unit-tested.
 */
export const groupMeetingsByDay = (meetings, now = new Date()) => {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const byDay = new Map();
  (Array.isArray(meetings) ? meetings : []).forEach((m) => {
    if (!m) return;
    const key = m.date || 'undated';
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(m);
  });
  const groups = Array.from(byDay.entries()).map(([key, list]) => {
    const d = new Date(key);
    const valid = !isNaN(d.getTime());
    let relative = '';
    let label = key === 'undated' ? 'No date set' : key;
    let time = 0;
    let isPast = false;
    if (valid) {
      const dayStart = new Date(d);
      dayStart.setHours(0, 0, 0, 0);
      time = dayStart.getTime();
      isPast = time < today.getTime();
      const diff = Math.round((dayStart - today) / 86400000);
      if (diff === 0) relative = 'Today';
      else if (diff === 1) relative = 'Tomorrow';
      else if (diff === -1) relative = 'Yesterday';
      label = d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
    }
    list.sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    return { key, label, relative, time, isPast, list };
  });
  groups.sort((a, b) => {
    if (a.isPast !== b.isPast) return a.isPast ? 1 : -1;
    return a.isPast ? b.time - a.time : a.time - b.time;
  });
  return groups;
};

/**
 * Build the member profile document from an approved application plus the
 * admin's edits in the approval form. Pure (no React/Firestore) so the approval
 * mapping — which previously mis-set the role and crashed on array skills — can
 * be unit-tested. Privilege/status fields are stripped; approveMember sets them
 * server-side from the trusted custom claim.
 */
/**
 * Make a user-provided URL safe to put in an <a href>. React escapes text but
 * NOT href protocols, so a member who saves `javascript:…` (or `data:`) as their
 * profile link would get it executed on click. This allows only http(s), treats
 * a scheme-less value (e.g. "linkedin.com/in/x") as https, and drops anything
 * with a disallowed scheme. Returns undefined for unusable input (renders no link).
 */
export const safeUrl = (url) => {
  if (!url) return undefined;
  const s = String(url).trim();
  if (!s) return undefined;
  if (/^https?:\/\//i.test(s)) return s;          // already http(s)
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return undefined; // some other scheme (javascript:, data:, …)
  return `https://${s}`;                            // scheme-less → assume https
};

export const buildApprovedMemberData = (app = {}, form = {}) => {
  const trim = (v) => (v == null ? '' : String(v).trim());
  const skills = toList(form.skills).length ? toList(form.skills) : toList(app.skills);
  // An explicit allowlist — deliberately NOT `...app`. The application doc is
  // written by the applicant, so spreading it would let them pre-seed any field
  // they like on their future member doc (e.g. telegramChatId, which members
  // can't set themselves). Every field registration collects is listed here;
  // id/uid/status/isAdmin are set server-side by approveMember.
  const member = {
    name: trim(form.name),
    email: trim(form.email),
    username: trim(form.username),
    department: form.department,
    role: form.role || 'Officer',
    phone: trim(form.phone),
    faculty: trim(form.faculty),
    reportsTo: form.reportsTo || app.reportsTo || null,
    skills,
    telegram: app.telegram || '',
    city: app.city || 'Tashkent',
    branch: app.branch || 'Main Campus',
    birthDate: app.birthDate || '',
    currentSchool: app.currentSchool || '',
    dreamUniversity: app.dreamUniversity || '',
    major: app.major || trim(form.faculty) || '',
    interests: Array.isArray(app.interests) ? app.interests : [],
    socialLinks: app.socialLinks || { linkedin: '', instagram: '' },
    avatar: app.avatar || '',
    joinDate: app.joinDate || app.date || new Date().toISOString().split('T')[0],
  };
  return member;
};

export const categoryColors = {
  Social: '#3b82f6',    // Vibrant Blue
  Academic: '#8b5cf6',  // Purple
  Sports: '#10b981',    // Emerald Green
  Welfare: '#f59e0b',   // Amber / Orange
  General: '#6366f1',   // Indigo
};

/**
 * Resizes and compresses an image file to a base64 JPEG data URL.
 * Ensures the image easily fits within Firestore's 1MB document size limit.
 */
export const compressImage = (file, maxDimension = 400, quality = 0.7) => {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      return reject(new Error('Invalid image file.'));
    }
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxDimension) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          }
        } else {
          if (height > maxDimension) {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = (err) => reject(err);
    };
    reader.onerror = (err) => reject(err);
  });
};

// The optional "about you" fields the short registration skips. Required ones
// (name, email, department, Telegram) are always present, so they don't count.
const PROFILE_FIELDS = [
  { key: 'avatar', label: 'a photo' },
  { key: 'currentSchool', label: 'your school' },
  { key: 'major', label: 'your major' },
  { key: 'interests', label: 'your interests' },
  { key: 'skills', label: 'your skills' },
  { key: 'phone', label: 'a phone number' },
  { key: 'birthDate', label: 'your birthday' },
  { key: 'dreamUniversity', label: 'your dream university' },
];

/**
 * How complete a member's optional profile is, for the Overview nudge.
 * @returns {{ percent: number, missing: string[] }} missing = labels, most useful first
 */
export const profileCompletion = (member = {}) => {
  const filled = (v) => (Array.isArray(v) ? v.length > 0 : String(v ?? '').trim() !== '');
  const missing = PROFILE_FIELDS.filter((f) => !filled(member?.[f.key])).map((f) => f.label);
  const percent = Math.round(((PROFILE_FIELDS.length - missing.length) / PROFILE_FIELDS.length) * 100);
  return { percent, missing };
};
