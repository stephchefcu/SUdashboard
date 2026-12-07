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
 * Former members are kept with status 'archived' (see Team). They must not
 * surface anywhere outside the admin Archive view — reporting lines, pickers,
 * counts — so every member list filters through this.
 */
export const isArchivedMember = (m) => (m?.status || '').toLowerCase() === 'archived';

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
 * Choices for a Settings-driven dropdown (`kind` = 'cities' | 'branches' |
 * 'departments'): the
 * admin's list (Settings → settings/registration, or a legacy top-level list)
 * plus any `extra` values already in use, de-duplicated. Never a built-in list —
 * an empty Settings list means no choices, not made-up ones.
 */
export const settingsOptions = (settings, kind, extra = []) => {
  const fromSettings = settings?.registration?.[kind] || settings?.[kind] || [];
  return Array.from(new Set([...(Array.isArray(fromSettings) ? fromSettings : []), ...extra]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean)));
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
    // Optional: left empty rather than invented (no made-up "Main Campus").
    city: app.city || '',
    branch: app.branch || '',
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

// Categorical colours (which kind of event), not status — so not the semantic
// tones. theme-allow on each line for the colour lint.
export const categoryColors = {
  Social: '#3b82f6',    // Vibrant Blue // theme-allow
  Academic: '#8b5cf6',  // Purple // theme-allow
  Sports: '#10b981',    // Emerald Green // theme-allow
  Welfare: '#f59e0b',   // Amber / Orange // theme-allow
  General: '#6366f1',   // Indigo // theme-allow
};

// The photo is shrunk to a few hundred pixels before it's stored, so the size
// of the original barely matters — a cap only guards against a file the phone
// would struggle to decode. (A 5MB cap here used to reject ordinary phone
// photos, which are routinely 5–12MB.)
export const MAX_PHOTO_BYTES = 25 * 1024 * 1024;

/**
 * Why `file` can't be used as a photo, as a message for the member — or ''
 * when it's fine to try. Pure, so it can be unit-tested.
 * An empty `type` is allowed: some phone pickers don't report one, and the
 * decode in compressImage is the real test.
 */
export const photoFileProblem = (file) => {
  if (!file) return 'No file selected.';
  if (file.type && !file.type.startsWith('image/')) return 'Please choose a photo (JPG or PNG).';
  if (file.size > MAX_PHOTO_BYTES) return 'That photo is too large (over 25 MB). Please choose a smaller one.';
  return '';
};

/**
 * The (longest side, JPEG quality) pairs compressImage tries, in order, when the
 * result has to fit a size budget: lower quality first, then smaller.
 */
export const photoAttempts = (maxDimension, quality) => {
  const steps = [[1, 1], [1, 0.8], [0.8, 0.8], [0.64, 0.75], [0.5, 0.7]];
  return steps.map(([d, q]) => [Math.round(maxDimension * d), Math.round(quality * q * 100) / 100]);
};

const fitWithin = (w, h, max) => (Math.max(w, h) <= max ? [w, h]
  : w > h ? [max, Math.round((h * max) / w)] : [Math.round((w * max) / h), max]);

/**
 * Resizes and compresses an image file to a base64 JPEG data URL.
 * Ensures the image easily fits within Firestore's 1MB document size limit.
 * With `maxChars`, it steps quality and size down (photoAttempts) until the
 * data URL fits, so a detailed photo still goes through — just smaller.
 * Rejects with a message that can be shown to the member as-is.
 */
export const compressImage = (file, maxDimension = 400, quality = 0.7, { maxChars = Infinity } = {}) => {
  return new Promise((resolve, reject) => {
    const problem = photoFileProblem(file);
    if (problem) return reject(new Error(problem));
    // An object URL rather than a FileReader data URL: no multi-MB base64 copy
    // of the original held in memory just to decode it.
    const src = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(src);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const attempts = Number.isFinite(maxChars) ? photoAttempts(maxDimension, quality) : [[maxDimension, quality]];
      for (const [dim, q] of attempts) {
        const [width, height] = fitWithin(img.width, img.height, dim);
        canvas.width = width;
        canvas.height = height;
        // JPEG has no transparency — paint a white background so a transparent
        // PNG doesn't come out black.
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const url = canvas.toDataURL('image/jpeg', q);
        if (url.length <= maxChars) return resolve(url);
      }
      reject(new Error('This photo is too detailed to send here. Please choose a smaller one, or a screenshot of it.'));
    };
    img.onerror = () => {
      URL.revokeObjectURL(src);
      // Typically HEIC (iPhone's format) in a browser that can't open it.
      reject(new Error("This photo's format can't be opened here. Please choose a JPG or PNG — a screenshot of the photo works too."));
    };
    img.src = src;
  });
};

/**
 * Turn what a member typed into a social-profile box into a link. People type
 * handles and bare addresses, not full URLs ("@nina", "linkedin.com/in/nina"),
 * and the boxes used to be type="url", which silently blocked the whole
 * profile save on anything without "https://". Plain handles become profile
 * URLs; everything else is returned trimmed (safeUrl adds https:// on display
 * and drops unsafe schemes).
 */
export const socialLink = (kind, value) => {
  const s = String(value ?? '').trim();
  if (!s) return '';
  // A link has a slash or names the site; anything else that looks like a
  // handle ("@nina", "nina.uz") is one — Instagram handles may contain dots.
  const isLink = s.includes('/') || /(instagram|linkedin)\.com/i.test(s) || /^[a-z][a-z0-9+.-]*:/i.test(s);
  const handle = s.replace(/^@/, '');
  if (!isLink && /^[A-Za-z0-9._-]+$/.test(handle)) {
    if (kind === 'instagram') return `https://instagram.com/${handle}`;
    if (kind === 'linkedin') return `https://linkedin.com/in/${handle}`;
  }
  return s;
};

