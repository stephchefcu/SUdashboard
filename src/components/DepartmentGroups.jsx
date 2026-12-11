import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { LuUsersRound } from 'react-icons/lu';
import { db } from '../firebase/config';
import { updateTelegramGroup } from '../firebase/telegram';
import { useNotify } from '../context/NotificationContext';
import { GROUP_POSTS, GROUP_LANGS, postOn } from '../utils/telegramGroups';
import { CardHeader, Badge, Field } from './ui';

const BOT = import.meta.env.VITE_TELEGRAM_BOT_USERNAME || '';

/**
 * Department Telegram groups (functions/deptGroups.js). The bot is added to a
 * group and its department's head (or an admin) sets it up in Telegram; this
 * card shows those groups and changes what they get. It reads tgGroupInfo (no
 * chat ids) and writes through the telegramGroupUpdate callable, which checks
 * head-or-admin again on the server — `canManage` only shows the controls.
 *   deptId: one department's groups (its page); none = every group (Settings).
 */
export default function DepartmentGroups({ deptId = null, canManage = false }) {
  const [groups, setGroups] = useState(null);
  const [busy, setBusy] = useState('');
  const { notify, confirm } = useNotify();

  useEffect(() => {
    if (!db) return undefined;
    const col = collection(db, 'tgGroupInfo');
    return onSnapshot(deptId ? query(col, where('deptId', '==', deptId)) : col,
      (snap) => setGroups(snap.docs.map((d) => ({ key: d.id, ...d.data() })).filter((g) => g.kind !== 'su')
        .sort((a, b) => String(a.department || '~').localeCompare(String(b.department || '~')) || String(a.title).localeCompare(String(b.title)))),
      () => setGroups([]));
  }, [deptId]);

  const run = async (g, op, arg, done) => {
    setBusy(`${g.key}:${op}:${arg || ''}`);
    try {
      await updateTelegramGroup(g.key, op, arg);
      if (done) notify(done, 'success');
    } catch (err) {
      notify(err?.code === 'functions/permission-denied' ? 'Only the department’s head or an admin can change this group.' : 'Could not save that — try again.', 'error');
    } finally {
      setBusy('');
    }
  };
  const unlink = async (g) => {
    if (!(await confirm({ title: `Stop posting to “${g.title}”?`, message: 'The bot says goodbye there and stops posting. The head can set it up again by sending /setup in the group.', confirmText: 'Stop posting' }))) return;
    run(g, 'unlink', null, 'The bot will stop posting to that group.');
  };

  const steps = (
    <ol style={{ margin: 0, paddingLeft: '20px', fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.7 }}>
      <li>An admin picks the department’s head in Settings → Organisation → Departments.</li>
      <li>The head connects their own Telegram (profile → Connect Telegram).</li>
      <li>Add {BOT ? <strong>@{BOT}</strong> : 'the bot'} to the department’s Telegram group.</li>
      <li>The head taps <strong>⚙️ Set up</strong> there (or sends /setup) and chooses what the bot posts.</li>
    </ol>
  );

  return (
    <div className="ui-card ui-card-lg" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <CardHeader icon={LuUsersRound} subtitle={deptId ? 'The department’s Telegram group: news, a morning summary, /today /week /tasks, and /task to make a task' : 'Each department’s own group: its news, a morning summary, /today /week /tasks, and /task to make a task'}>
        {deptId ? 'Telegram group' : 'Department Telegram groups'}
      </CardHeader>
      {groups === null ? <div className="ui-empty">Loading…</div> : groups.length === 0 ? steps : groups.map((g) => (
        <section key={g.key} aria-label={`Telegram group ${g.title}`} style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
            <span className="ui-item-title">{g.title || 'Untitled group'}</span>
            {!deptId && g.department && <Badge tone="info">{g.department}</Badge>}
            <Badge tone={g.status === 'active' ? 'success' : 'warning'}>{g.status === 'active' ? 'Posting' : 'Waiting for setup'}</Badge>
          </div>
          {g.status !== 'active' ? (
            <p className="ui-card-subtitle" style={{ margin: 0 }}>Added to the group — the department’s head finishes the setup in Telegram (⚙️ Set up, or /setup).</p>
          ) : (
            <>
              {g.setupByName && <p className="ui-card-subtitle" style={{ margin: '0 0 8px' }}>Set up by {g.setupByName}</p>}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))', gap: '6px' }}>
                {GROUP_POSTS.map((p) => (
                  <label key={p.key} className="ui-list-item" style={{ cursor: canManage ? 'pointer' : 'default', justifyContent: 'flex-start', gap: '10px' }}>
                    <input type="checkbox" checked={postOn(g, p.key)} disabled={!canManage || busy === `${g.key}:post:${p.key}`}
                      onChange={() => run(g, 'post', p.key)} style={{ width: '18px', height: '18px', accentColor: 'var(--accent-start)', flexShrink: 0 }} />
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)' }}>{p.label}</span>
                      <span className="ui-card-subtitle" style={{ display: 'block' }}>{p.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap', marginTop: '10px' }}>
                <Field label="Language" style={{ flex: '0 1 180px' }}>
                  <select className="form-select" value={g.lang || 'en'} disabled={!canManage || !!busy} onChange={(e) => run(g, 'lang', e.target.value)}>
                    {GROUP_LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                  </select>
                </Field>
                <label className="ui-list-item" style={{ cursor: canManage ? 'pointer' : 'default', gap: '10px', justifyContent: 'flex-start', flex: '1 1 220px' }}>
                  <input type="checkbox" checked={g.quiet === true} disabled={!canManage || busy === `${g.key}:quiet:`}
                    onChange={() => run(g, 'quiet')} style={{ width: '18px', height: '18px', accentColor: 'var(--accent-start)', flexShrink: 0 }} />
                  <span style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)' }}>Quiet at night (22:00–08:00)</span>
                </label>
              </div>
            </>
          )}
          {canManage && (
            <button type="button" className="btn-secondary ui-btn-sm" onClick={() => unlink(g)} disabled={!!busy} style={{ marginTop: '10px' }}>
              Stop posting to this group
            </button>
          )}
        </section>
      ))}
      {groups && groups.length > 0 && !deptId && (
        <details>
          <summary className="ui-link" style={{ cursor: 'pointer', fontSize: '0.85rem' }}>How to add another group</summary>
          <div style={{ marginTop: '8px' }}>{steps}</div>
        </details>
      )}
    </div>
  );
}
