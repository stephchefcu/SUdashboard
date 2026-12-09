import { useState } from 'react';
import { LuSend } from 'react-icons/lu';
import { usePeople, useActions } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { CardHeader, Badge } from './ui';

const BOT = import.meta.env.VITE_TELEGRAM_BOT_USERNAME || '';
// The full form: in a group, Telegram may not pass a bare /linkgroup to the
// bot (privacy mode), but a command addressed to it always arrives.
const LINK_CMD = `/linkgroup${BOT ? `@${BOT}` : ''}`;

const TOGGLES = [
  { key: 'postEvents', label: 'New events', hint: 'With an “I’m going” button members can tap in the group.' },
  { key: 'postAnnouncements', label: 'Admin notices', hint: 'When an admin sends a dashboard notice to Telegram.' },
];

/**
 * Settings → Telegram group: the bot posts new events and admin notices in the
 * SU's own Telegram group. Linking happens in the group (an admin sends
 * /linkgroup there), so the group's chat id never passes through the app;
 * settings/telegramGroup only holds whether it's on and what to post.
 */
export default function TelegramGroupSettings() {
  const { settings = {} } = usePeople();
  const { saveSetting } = useActions();
  const { notify, confirm } = useNotify();
  const [busy, setBusy] = useState('');
  const g = settings.telegramGroup || {};
  const linked = g.linked === true;

  const save = async (key, patch, message) => {
    setBusy(key);
    try { await saveSetting('telegramGroup', patch); if (message) notify(message, 'success'); } catch { notify('Could not save the setting.', 'error'); } finally { setBusy(''); }
  };
  const unlink = async () => {
    if (!(await confirm({ title: 'Stop posting to the group?', message: `The bot stops posting there. An admin can link it again by sending ${LINK_CMD} in the group.`, confirmText: 'Stop posting' }))) return;
    save('unlink', { linked: false }, 'The bot will stop posting to the group.');
  };

  return (
    <div className="ui-card ui-card-lg" style={{ display: 'flex', flexDirection: 'column' }}>
      <CardHeader icon={LuSend} subtitle="New events and admin notices in the SU’s Telegram group"
        action={<Badge tone={linked ? 'success' : 'neutral'}>{linked ? 'Linked' : 'Not linked'}</Badge>}>
        Telegram group
      </CardHeader>
      {linked ? (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {TOGGLES.map((t) => (
              <label key={t.key} className="ui-list-item" style={{ cursor: 'pointer', justifyContent: 'flex-start', gap: '12px' }}>
                <input type="checkbox" checked={g[t.key] !== false} disabled={busy === t.key}
                  onChange={(e) => save(t.key, { [t.key]: e.target.checked })}
                  aria-label={`Post ${t.label.toLowerCase()} to the group`} style={{ width: '18px', height: '18px', accentColor: 'var(--accent-start)' }} />
                <span style={{ minWidth: 0 }}>
                  <span className="ui-item-title" style={{ display: 'block', fontSize: '0.9rem' }}>{t.label}</span>
                  <span className="ui-card-subtitle" style={{ display: 'block' }}>{t.hint}</span>
                </span>
              </label>
            ))}
          </div>
          <button type="button" className="btn-secondary ui-btn-sm" onClick={unlink} disabled={busy === 'unlink'} style={{ alignSelf: 'flex-start', marginTop: '14px' }}>
            Stop posting to the group
          </button>
        </>
      ) : (
        <ol style={{ margin: 0, paddingLeft: '20px', fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.7 }}>
          <li>Connect your own Telegram first (your profile → Connect Telegram).</li>
          <li>Add {BOT ? <strong>@{BOT}</strong> : 'the bot'} to the SU group.</li>
          <li>In the group, send <code style={{ overflowWrap: 'anywhere' }}>{LINK_CMD}</code>. If you are an anonymous admin there, turn that off first.</li>
        </ol>
      )}
      <p style={{ margin: '12px 0 0', fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
        Members tap buttons in the group as themselves — their own linked Telegram decides what they may do.
      </p>
    </div>
  );
}
