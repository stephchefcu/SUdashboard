import { useState } from 'react';
import { LuLink, LuTrash2, LuExternalLink } from 'react-icons/lu';
import { useData } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { safeUrl, formatDate } from '../utils/helpers';

/** Hostname for display ("drive.google.com"), or the raw text. */
const hostOf = (url) => {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
};

/**
 * A project's Resources tab: the links its team keeps coming back to — Drive
 * folders, posters, budgets, contacts. Anyone who can open the project sees
 * them; its people (canEdit) can add and remove. Links open in a new tab and
 * only http(s) is allowed (safeUrl).
 */
export default function ProjectResources({ project, canEdit }) {
  const { members = [], addProjectResource, removeProjectResource } = useData();
  const { notify, confirm } = useNotify();
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const list = Array.isArray(project?.resources) ? project.resources : [];

  const add = async (e) => {
    e.preventDefault();
    const href = safeUrl(url);
    if (!href) { notify('Enter a web link (e.g. drive.google.com/…).', 'error'); return; }
    setBusy(true);
    const ok = await addProjectResource(project, { title: title.trim() || hostOf(href), url: href });
    setBusy(false);
    if (ok) { setTitle(''); setUrl(''); }
  };

  const remove = async (r) => {
    const yes = await confirm({ title: 'Remove this link?', message: `“${r.title}” will be removed from the project for everyone.`, confirmText: 'Remove' });
    if (yes) removeProjectResource(project, r);
  };

  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '18px' }}>
      <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>Resources</div>
      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '2px 0 14px' }}>
        Links the team needs — Drive folders, posters, budgets, contacts — in one place instead of buried in chat.
      </div>

      {canEdit && (
        <form onSubmit={add} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
          <input className="form-input" placeholder="Name (e.g. Poster drafts)" value={title} maxLength={120}
            onChange={(e) => setTitle(e.target.value)} style={{ flex: '1 1 180px', margin: 0 }} />
          <input className="form-input" placeholder="Link (e.g. drive.google.com/…)" value={url} inputMode="url" autoCapitalize="none"
            onChange={(e) => setUrl(e.target.value)} style={{ flex: '2 1 240px', margin: 0 }} required />
          <button type="submit" className="btn-primary" disabled={busy || !url.trim()} style={{ padding: '8px 16px' }}>
            {busy ? 'Adding…' : '+ Add link'}
          </button>
        </form>
      )}

      {list.length === 0 ? (
        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', padding: '6px 0' }}>
          No links yet.{canEdit ? ' Add the first one above.' : ''}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {[...list].sort((a, b) => String(b.addedAt).localeCompare(String(a.addedAt))).map((r) => {
            const href = safeUrl(r.url);
            const by = members.find((m) => m.id === r.addedBy)?.name;
            return (
              <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 0', borderTop: '1px solid var(--border-subtle)' }}>
                <LuLink style={{ color: 'var(--accent-start)', flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.88rem', fontWeight: 650, color: 'var(--text-primary)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      {r.title} <LuExternalLink size={12} style={{ color: 'var(--text-muted)' }} />
                    </a>
                  ) : <span style={{ fontSize: '0.88rem', fontWeight: 650 }}>{r.title}</span>}
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {hostOf(r.url)}{by ? ` · added by ${by}` : ''}{r.addedAt ? ` · ${formatDate(r.addedAt)}` : ''}
                  </div>
                </div>
                {canEdit && (
                  <button type="button" onClick={() => remove(r)} title="Remove link" aria-label={`Remove ${r.title}`}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px' }}>
                    <LuTrash2 size={14} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
