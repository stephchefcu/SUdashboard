// One meaning per colour. Every status / priority in the app maps to a tone,
// and a tone maps to CSS variables defined in index.css (light + dark). Don't
// write raw greens / ambers / reds / blues in components — use toneStyle() or
// <Badge status=…>. Categorical colours (event categories, calendar types) are
// data, not status, and stay in helpers.categoryColors.

export const STATUS_TONE = {
  // work
  todo: 'neutral', 'in-progress': 'info', review: 'warning', done: 'success', archived: 'neutral',
  // approval
  proposed: 'warning', pending: 'warning', approved: 'success', denied: 'danger', rejected: 'danger',
  accepted: 'success', declined: 'danger',
  // schedule
  upcoming: 'info', completed: 'success', cancelled: 'danger',
  // suggestions (src/utils/ideas.js)
  published: 'success', open: 'info', reviewed: 'success', new: 'warning', reviewing: 'info', planned: 'info', 'not-now': 'neutral',
};

export const PRIORITY_TONE = { urgent: 'danger', high: 'warning', medium: 'info', low: 'neutral' };

const norm = (s) => String(s || '').trim().toLowerCase().replace(/[\s_]+/g, '-');

/** 'success' | 'warning' | 'danger' | 'info' | 'neutral' for a status string. */
export const toneOf = (status) => STATUS_TONE[norm(status)] || 'neutral';
export const priorityTone = (priority) => PRIORITY_TONE[norm(priority)] || 'neutral';

/**
 * CSS values for a tone: { color, bg, border, solid } — `color` on `bg` for a
 * soft pill; `solid` is a fill that takes white text in both themes.
 */
export function toneStyle(tone) {
  const t = ['success', 'warning', 'danger', 'info'].includes(tone) ? tone : 'neutral';
  return {
    color: `var(--${t})`,
    bg: `var(--${t}-bg)`,
    border: t === 'neutral' ? 'var(--border-hover)' : `var(--${t}-border)`,
    solid: `var(--${t}-solid)`,
  };
}

/** "in-progress" → "In progress". */
export const statusLabel = (status) => {
  const s = norm(status).replace(/-/g, ' ');
  return s ? s[0].toUpperCase() + s.slice(1) : '';
};
