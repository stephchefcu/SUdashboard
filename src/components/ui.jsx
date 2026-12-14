// The app's building blocks. Styles live in index.css under "UI BUILDING
// BLOCKS"; these are thin wrappers so pages stop hand-rolling cards, titles,
// tiles, avatars and badges with inline styles.
import { useState, useId, Children, isValidElement, cloneElement } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { LuChevronDown, LuChevronRight, LuUser, LuSearch, LuArrowLeft, LuHistory } from 'react-icons/lu';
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
      {member?.avatar ? <img src={member.avatar} alt="" loading="lazy" /> : name.trim() ? getInitials(name) : <LuUser style={{ fontSize: '1.15em' }} />}
    </span>
  );
}

/**
 * A person as a chip (face + name) that opens their profile — or plain text when
 * they aren't a known member (legacy names). `from` is the breadcrumb back
 * ({ label, path }). Clicks don't reach a clickable card underneath.
 */
export function PersonChip({ member, name, from, size = 22, className, title, children }) {
  const label = member?.name || name || '';
  const body = <><Avatar member={member || { name: label }} size={size} /> {label}{children}</>;
  if (!member?.id) return <span className={cx('ui-chip', className)} style={{ cursor: 'default' }} title={title}>{body}</span>;
  return (
    <Link to={`/app/profile/${encodeURIComponent(member.id)}`} state={from ? { from } : undefined} className={cx('ui-chip ui-person-link', className)} title={title} onClick={(e) => e.stopPropagation()}>
      {body}
    </Link>
  );
}

/** Faces in a row, each opening that person's profile (cards). */
export function AvatarLinks({ people = [], max = 5, size = 26, from, className = 'ui-avatar-stack' }) {
  return <>{people.slice(0, max).map((m) => (m?.id && m.known !== false
    ? (
      <Link key={m.id} to={`/app/profile/${encodeURIComponent(m.id)}`} state={from ? { from } : undefined} className={className} title={m.name}
        onClick={(e) => e.stopPropagation()}>
        <Avatar member={m} size={size} /><span className="sr-only">{m.name}</span>
      </Link>
    )
    : <span key={m?.id || m?.name} className={className} title={m?.name}><Avatar member={m} size={size} /></span>))}</>;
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
export function Collapsible({ id, icon: Icon, title, count, defaultOpen = true, forceOpen = false, variant = 'quiet', children }) {
  const key = `ui-collapse:${id}`;
  const [open, setOpen] = useState(() => {
    if (forceOpen) return true;
    try { const v = localStorage.getItem(key); return v == null ? defaultOpen : v === '1'; } catch { return defaultOpen; }
  });
  const toggle = () => setOpen((o) => {
    try { localStorage.setItem(key, o ? '0' : '1'); } catch { /* private mode */ }
    return !o;
  });
  return (
    <Card variant={variant} id={id}>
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

/* ------------------------------------------------------------------ forms */

/** A titled group of fields. Use a few per form, in the order people fill them in. */
export function FormSection({ title, description, children, className }) {
  return (
    <section className={cx('ui-form-section', className)}>
      {(title || description) && (
        <header className="ui-form-section-head">
          {title && <h4 className="ui-form-section-title">{title}</h4>}
          {description && <p className="ui-form-section-desc">{description}</p>}
        </header>
      )}
      <div className="ui-form-section-body">{children}</div>
    </section>
  );
}

/**
 * One labelled input. `required` adds a red asterisk, `optional` a quiet
 * "(optional)"; `hint` sits under the input, `error` replaces it in red.
 */
const CONTROLS = new Set(['input', 'select', 'textarea']);

export function Field({ label, htmlFor, required, optional, hint, error, children, className, style }) {
  // A single input / select / textarea child is tied to the label (and to the
  // hint or error below it) automatically, so screen readers announce it and a
  // click on the label focuses it. Anything else can pass htmlFor.
  const autoId = useId();
  const only = Children.count(children) === 1 && isValidElement(children) && CONTROLS.has(children.type) ? children : null;
  const id = htmlFor || only?.props.id || (only ? `${autoId}-control` : undefined);
  const noteId = (error || hint) ? `${autoId}-note` : undefined;
  const control = only
    ? cloneElement(only, {
      id,
      'aria-describedby': [only.props['aria-describedby'], noteId].filter(Boolean).join(' ') || undefined,
    })
    : children;
  return (
    <div className={cx('ui-field', className)} style={style}>
      {label && (
        <label className="form-label" htmlFor={id}>
          {label}
          {required && <span className="ui-required" aria-hidden="true"> *</span>}
          {optional && <span className="ui-optional"> (optional)</span>}
        </label>
      )}
      {control}
      {error ? <div className="ui-field-error" role="alert" id={noteId}>{error}</div> : hint ? <div className="ui-field-hint" id={noteId}>{hint}</div> : null}
    </div>
  );
}

/** Fields side by side; wraps to one column when narrow (phones). */
export function FieldRow({ children, min = 180 }) {
  return <div className="ui-field-row" style={{ '--min': `${min}px` }}>{children}</div>;
}

/**
 * Pick members: search by name / role / department, quick-add my
 * department (and optionally everyone), clear. `value` is a list of member ids.
 */
// `hint(member)` → a short note after a name (e.g. "3 projects", how busy they
// are), or '' for none; `hintNote` explains it under the list.
export function MemberPicker({ members = [], value = [], onChange, myDepartment, allowAll = false, label = 'People', emptyText = 'No team members available.', hint, hintNote }) {
  const [q, setQ] = useState('');
  const selected = Array.isArray(value) ? value : [];
  const query = q.trim().toLowerCase();
  const options = !query ? members : members.filter((m) => m && [m.name, m.role, m.department]
    .some((x) => String(x || '').toLowerCase().includes(query)));
  const set = (ids) => onChange(Array.from(new Set(ids)));
  const toggle = (id) => set(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const deptIds = myDepartment ? members.filter((m) => m && m.department === myDepartment).map((m) => m.id) : [];
  return (
    <Field label={<>{label}{selected.length > 0 && <span className="ui-optional"> · {selected.length} selected</span>}</>}>
      <div className="ui-picker-tools">
        <input className="form-input" placeholder="Search by name, role or department" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Search ${String(label).toLowerCase()}`} />
        {deptIds.length > 0 && <button type="button" className="btn-secondary ui-picker-btn" onClick={() => set([...selected, ...deptIds])}>+ My department</button>}
        {allowAll && <button type="button" className="btn-secondary ui-picker-btn" onClick={() => set(members.map((m) => m.id))}>+ Everyone</button>}
        {selected.length > 0 && <button type="button" className="ui-link ui-picker-clear" onClick={() => onChange([])}>Clear</button>}
      </div>
      <div className="ui-picker-list">
        {members.length === 0 && <span className="ui-empty">{emptyText}</span>}
        {members.length > 0 && options.length === 0 && <span className="ui-empty">No members match “{q}”.</span>}
        {options.map((m) => {
          const on = selected.includes(m.id);
          const note = hint ? hint(m) : '';
          return (
            <button type="button" key={m.id} className={cx('ui-chip', on && 'is-on')} aria-pressed={on} onClick={() => toggle(m.id)} title={[m.role, m.department, note].filter(Boolean).join(' · ')}>
              <Avatar member={m} size={22} />
              <span>{m.name}</span>
              {note && <span className="ui-chip-hint">· {note}</span>}
            </button>
          );
        })}
      </div>
      {hintNote && members.length > 0 && <div className="ui-field-hint">{hintNote}</div>}
    </Field>
  );
}

/* --------------------------------------------------------- list pages */
// Every list page (Team, Projects, Events, Meetings, Applications) has the same
// toolbar: a Segmented "All | Mine" first, then FilterSelects, then a SearchBox
// on the right. Finished / archived items sit behind one PastLink at the bottom
// of the list; while they're shown, BackToList takes the Segmented's place.

/** The filter row above a list. Children go left; `search` (a SearchBox) right. */
export function Toolbar({ children, search }) {
  return (
    <div className="ui-toolbar">
      <div className="ui-toolbar-filters">{children}</div>
      {search}
    </div>
  );
}

/**
 * A pill switch between a few views of the same list ("All | Mine",
 * "Grid | Org chart"). `options` = [{ value, label, icon? }].
 */
export function Segmented({ value, onChange, options, label }) {
  return (
    <div className="view-toggle" role="group" aria-label={label}>
      {options.map(({ value: v, label: l, icon: Icon }) => (
        <button key={v} type="button" className={cx('view-toggle-btn', value === v && 'active')} aria-pressed={value === v} onClick={() => onChange(v)}>
          {Icon && <Icon aria-hidden="true" />}{l}
        </button>
      ))}
    </div>
  );
}

/**
 * A compact dropdown filter. `allValue` (default 'All') is the "no filter"
 * choice, shown as `allLabel`; `options` are strings or { value, label }.
 */
export function FilterSelect({ value, onChange, allLabel, allValue = 'All', options, label }) {
  return (
    <select className="form-select ui-filter-select" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label || allLabel}>
      <option value={allValue}>{allLabel}</option>
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value;
        return <option key={v} value={v}>{typeof o === 'string' ? o : o.label}</option>;
      })}
    </select>
  );
}

/** The list's search box (right-hand end of the Toolbar). */
export function SearchBox({ value, onChange, placeholder = 'Search…' }) {
  return (
    <div className="search-input ui-toolbar-search">
      <LuSearch aria-hidden="true" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

/** "See past events (12)" — the one way into finished / archived items, under the list. */
export function PastLink({ onClick, children, count }) {
  return (
    <div className="ui-past-link">
      <button type="button" className="ui-link" onClick={onClick}>
        <LuHistory aria-hidden="true" /> {children}{count != null ? ` (${count})` : ''}
      </button>
    </div>
  );
}

/** Shown in place of a past list while its history loads (useHistory). */
export function LoadingPast({ children = 'Loading past items…' }) {
  return <div role="status" className="ui-loading-past">{children}</div>;
}

/** "← Back to events" — replaces the Segmented while past items are shown. */
export function BackToList({ onClick, children }) {
  return (
    <button type="button" className="ui-pill-btn" onClick={onClick}>
      <LuArrowLeft aria-hidden="true" /> {children}
    </button>
  );
}

/* ---------------------------------------------------- tabs and crumbs */

/**
 * Underlined tabs between the sections of one place (Projects | Events,
 * Tasks / Events / Chat / Resources). Each tab is a route (`to`) or a local
 * choice (`value` + `onChange`). Views and filters of one list use Segmented.
 */
export function Tabs({ label, tabs, value, onChange }) {
  return (
    <nav className="ui-tabs" aria-label={label} role={onChange ? 'tablist' : undefined}>
      {tabs.map((t) => {
        const inner = (<>{t.icon}{t.label}{t.badge > 0 && <span className="ui-tab-badge">{t.badge}</span>}{t.dot && <span className="ui-tab-dot" aria-label="new messages" />}</>);
        return t.to ? (
          <NavLink key={t.to} to={t.to} end className={({ isActive }) => cx('ui-tab', isActive && 'is-active')}>{inner}</NavLink>
        ) : (
          <button key={t.value} type="button" role="tab" aria-selected={value === t.value} className={cx('ui-tab', value === t.value && 'is-active')} onClick={() => onChange(t.value)}>{inner}</button>
        );
      })}
    </nav>
  );
}

/** "Projects & Events › Freshers Week" above a detail page. `items` = [{ label, to }]. */
export function Breadcrumb({ items = [], current }) {
  return (
    <nav className="ui-breadcrumb" aria-label="Breadcrumb">
      {items.map((it) => (
        <span key={it.to} className="ui-breadcrumb-item">
          <Link to={it.to}>{it.label}</Link>
          <LuChevronRight aria-hidden="true" />
        </span>
      ))}
      <span className="ui-breadcrumb-current" aria-current="page">{current}</span>
    </nav>
  );
}

/* ------------------------------------------------------------- loading */

/** A grey placeholder block that shimmers while content loads. */
export function Skeleton({ w = '100%', h = 14, r, style }) {
  return <span className="ui-skeleton" aria-hidden="true" style={{ width: w, height: h, borderRadius: r, ...style }} />;
}

/** A page-shaped placeholder: title, subtitle and a few cards of lines. */
export function PageSkeleton({ cards = 3 }) {
  return (
    <div role="status" aria-label="Loading" className="ui-page-skeleton">
      <Skeleton w="38%" h={28} r={8} style={{ maxWidth: 280 }} />
      <Skeleton w="58%" h={14} style={{ maxWidth: 420, marginTop: 10 }} />
      <div className="ui-page-skeleton-grid">
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="ui-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
              <Skeleton w={30} h={30} r="50%" />
              <Skeleton w="45%" h={16} />
            </div>
            <Skeleton w="92%" />
            <Skeleton w="78%" style={{ marginTop: 10 }} />
            <Skeleton w="64%" style={{ marginTop: 10 }} />
          </div>
        ))}
      </div>
    </div>
  );
}
