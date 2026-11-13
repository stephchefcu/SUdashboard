#!/usr/bin/env node
/**
 * Dark-theme regression guard.
 *
 * The whole UI is driven by CSS variables, so a raw light colour hard-coded in a
 * JSX `style={{ ... }}` prop overrides the theme and shows up as a light patch
 * (or invisible dark-on-dark text) in dark mode. This script fails the build if
 * it finds such colours, so they can't creep back in after the big dark-theme
 * cleanup. Use a CSS variable instead: var(--bg-card), var(--text-primary),
 * var(--border-subtle), var(--bg-secondary), var(--text-muted), …
 *
 * Escape hatches:
 *   • Whole intentionally-light pages are allow-listed below (login/registration
 *     are standalone light surfaces; the ErrorBoundary is a standalone fallback).
 *   • For a one-off legitimate case (e.g. a white button sitting on a coloured
 *     hero), add a `theme-allow` comment on the same line.
 *
 * Note: white text (color:'#fff' / '#ffffff') is intentionally NOT flagged — it
 * is correct on accent-coloured buttons — and hex inside gradients is ignored.
 */
import fs from 'fs';
import path from 'path';

const SRC = path.resolve('src');

// Files that are deliberately light in both themes.
const ALLOW_FILES = new Set([
  'pages/LandingPage.jsx',
  'components/ErrorBoundary.jsx',
  'components/WelcomeOverlay.jsx',
]);

// Solid light backgrounds, the darkest text shades, and light borders/dividers.
const CHECKS = [
  { label: 'light background', re: /background(?:Color)?:\s*'#(?:fff|ffffff|f8fafc|f1f5f9|fafafa|f9fafb|fffcfc|fcfcfc)'/i },
  { label: 'dark text', re: /(?:^|[^a-zA-Z])color:\s*'#(?:0f172a|0f172b|1e293b|1e2937|111827|334155)'/i },
  { label: 'light border', re: /border[a-zA-Z]*:\s*'[^']*#(?:e2e8f0|cbd5e1|f1f5f9)[^']*'/i },
  // Status colours come from the semantic tokens (var(--success), var(--warning),
  // var(--danger), var(--info), var(--accent-start) — see src/utils/tones.js), so
  // a status looks the same everywhere and follows the theme.
  // Corner sizes come from the radius tokens (--radius-xs/sm/md/card/lg/xl/full),
  // so the same kind of thing has the same corners on every page.
  { label: 'hand-set corner size', re: /border(?:Top|Bottom)?(?:Left|Right)?Radius:\s*'[^']*\d+px/ },
  { label: 'raw status colour', re: /'#(?:10b981|059669|16a34a|ef4444|dc2626|b91c1c|f59e0b|d97706|b45309|92400e|3b82f6|2563eb|9c1b2f)'|'rgba\((?:16, ?185, ?129|239, ?68, ?68|245, ?158, ?11|59, ?130, ?246|156, ?27, ?47), ?0?\.[0-9]+\)'/i },
];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.jsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const violations = [];
for (const file of walk(SRC)) {
  const rel = path.relative(SRC, file).replace(/\\/g, '/');
  if (ALLOW_FILES.has(rel)) continue;
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (line.includes('theme-allow')) return;
    for (const { label, re } of CHECKS) {
      if (re.test(line)) {
        violations.push({ file: `src/${rel}`, line: i + 1, label, text: line.trim().slice(0, 120) });
        break;
      }
    }
  });
}

if (violations.length) {
  console.error(`\n✖ theme-colours: ${violations.length} hard-coded colour(s) or corner size(s) in inline styles (these break dark mode / consistency):\n`);
  for (const v of violations) console.error(`  ${v.file}:${v.line}  [${v.label}]\n     ${v.text}`);
  console.error('\n  Fix: use a CSS variable (var(--bg-card), var(--text-primary), var(--border-subtle), var(--success), var(--danger), var(--radius-md), …).');
  console.error('  Intentional (e.g. on a coloured hero)? Add a  theme-allow  comment on that line.\n');
  process.exit(1);
}
console.log('✓ theme-colours: no hard-coded light or status colours or corner sizes in inline styles.');
