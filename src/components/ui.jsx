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

/** A card's header: icon chip, title, optional one-line subtitle, optional action. */
export function CardHeader({ icon: Icon, subtitle, action, children }) {
  return (
    <div className="ui-card-header">
      {Icon && <span className="ui-row-icon" data-tone="accent" aria-hidden="true"><Icon /></span>}
      <div className="ui-row-main">
        <h3 className="ui-section-title" style={{ margin: 0 }}>{children}</h3>
        {subtitle && <div className="ui-card-subtitle">{subtitle}</div>}
      </div>
      {action}
    </div>
  );
}

/**
 * A figure with a label, for stat rows. Numbers and number-like strings
 * ("1h 32m", "2/2", "< 1 year") are set large; names and other text smaller.
 * `tone` ('warning' | 'danger' | 'success' | 'info') colours the figure.
 */
export function StatTile({ icon: Icon, label, value, hint, tone }) {
  const isText = typeof value !== 'number' && !/^[\d<]/.test(String(value ?? ''));
  return (
    <div className="ui-stat">
      <div className="ui-stat-label">{Icon && <Icon aria-hidden="true" />}{label}</div>
      <div className={cx('ui-stat-value', isText && 'is-text')} style={tone ? { color: `var(--${tone})` } : undefined} title={isText ? String(value) : undefined}>{value}</div>
      {hint ? <div className="ui-stat-hint" title={typeof hint === 'string' ? hint : undefined}>{hint}</div> : null}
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
