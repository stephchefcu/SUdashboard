// The app's building blocks. Styles live in index.css under "UI BUILDING
// BLOCKS"; these are thin wrappers so pages stop hand-rolling cards, titles,
// tiles, avatars and badges with inline styles.
import { useState } from 'react';
import { LuChevronDown } from 'react-icons/lu';
import { getInitials } from '../utils/helpers';
import { toneOf, statusLabel } from '../utils/tones';

const cx = (...parts) => parts.filter(Boolean).join(' ');

/** A surface. variant: 'primary' (the thing that needs you) | 'quiet' (supporting). */
export function Card({ variant, size, className, children, as: Tag = 'div', ...rest }) {
  return (
    <Tag className={cx('ui-card', variant && `ui-card-${variant}`, size === 'lg' && 'ui-card-lg', className)} {...rest}>
      {children}
    </Tag>
  );
}

/** A card / section heading: optional line icon, count pill and right-hand action. */
export function SectionTitle({ icon: Icon, count, action, children, as: Tag = 'h3', className, ...rest }) {
  return (
    <Tag className={cx('ui-section-title', className)} {...rest}>
      {Icon && <Icon aria-hidden="true" />}
      <span>{children}</span>
      {count != null && <span className="ui-count">{count}</span>}
      {action && <span className="ui-section-action">{action}</span>}
    </Tag>
  );
}

/** A number (or short text) with a label, for stat rows. */
export function StatTile({ icon: Icon, label, value, hint }) {
  const isText = typeof value !== 'number';
  return (
    <div className="ui-stat">
      <div className="ui-stat-label">{Icon && <Icon aria-hidden="true" />}{label}</div>
      <div className={cx('ui-stat-value', isText && 'is-text')} title={isText ? String(value) : undefined}>{value}</div>
      {hint ? <div className="ui-stat-hint" title={hint}>{hint}</div> : null}
    </div>
  );
}

/** A member's face: their photo, or initials. `member` needs { name, avatar }. */
export function Avatar({ member, size = 32, className, style }) {
  const name = member?.name || '';
  return (
    <span className={cx('ui-avatar', className)} style={{ '--s': `${size}px`, ...style }} aria-hidden="true">
      {member?.avatar ? <img src={member.avatar} alt="" loading="lazy" /> : getInitials(name || '?')}
    </span>
  );
}

/** A status pill. Pass `status` (tone + label are derived) or `tone` + children. */
export function Badge({ status, tone, children, className, ...rest }) {
  return (
    <span className={cx('ui-badge', className)} data-tone={tone || (status ? toneOf(status) : 'neutral')} {...rest}>
      {children ?? statusLabel(status)}
    </span>
  );
}

/**
 * A card whose body folds away; the open/closed choice is remembered per
 * browser under `id` (a UI preference — no personal data).
 */
export function Collapsible({ id, icon: Icon, title, count, defaultOpen = true, variant = 'quiet', children }) {
  const key = `ui-collapse:${id}`;
  const [open, setOpen] = useState(() => {
    try { const v = localStorage.getItem(key); return v == null ? defaultOpen : v === '1'; } catch { return defaultOpen; }
  });
  const toggle = () => setOpen((o) => {
    try { localStorage.setItem(key, o ? '0' : '1'); } catch { /* private mode */ }
    return !o;
  });
  return (
    <Card variant={variant}>
      <button type="button" className="ui-collapse-head" aria-expanded={open} onClick={toggle}>
        {Icon && <Icon aria-hidden="true" />}
        <span>{title}</span>
        {count != null && <span className="ui-count">{count}</span>}
        <LuChevronDown className="ui-collapse-chevron" aria-hidden="true" />
      </button>
      {open && <div className="ui-collapse-body">{children}</div>}
    </Card>
  );
}
