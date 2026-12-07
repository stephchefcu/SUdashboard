import { useState } from 'react';
import { LuBell } from 'react-icons/lu';
import { useActions } from '../../context/DataContext';
import { CardHeader, Field } from '../ui';
import { NOTIFY_KINDS, BOT_LANGS, wantsNotify, withNotify } from '../../utils/notifySettings';

/**
 * Your own profile, Telegram connected: what the bot sends you. The same
 * settings as the bot's /settings (members.notify.<key>, morningBrief).
 */
export default function NotifySettingsCard({ member }) {
  const { saveMember } = useActions();
  const [busy, setBusy] = useState(null);

  const toggle = async (key, on) => {
    setBusy(key);
    try { await saveMember(withNotify(member, key, on), { base: member }); } finally { setBusy(null); }
  };

  return (
    <div className="ui-card ui-card-lg" id="notify-settings" style={{ marginTop: '24px' }}>
      <CardHeader icon={LuBell} subtitle="What the bot sends you, and in which language. Approvals and things assigned to you always come. Nothing arrives 22:00–08:00: it waits for the morning. Also in the bot: /settings">
        Telegram notifications
      </CardHeader>
      <Field label="Language of the bot’s messages" htmlFor="bot-lang" style={{ maxWidth: '280px', marginBottom: '14px' }}>
        <select id="bot-lang" className="form-select" value={member.lang || 'en'} disabled={busy === 'lang'}
          onChange={async (e) => { setBusy('lang'); try { await saveMember({ ...member, lang: e.target.value }, { base: member }); } finally { setBusy(null); } }}>
          {BOT_LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
        </select>
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '10px' }}>
        {NOTIFY_KINDS.map((k) => (
          <label key={k.key} className="ui-list-item" style={{ cursor: 'pointer', justifyContent: 'flex-start', gap: '12px' }}>
            <input type="checkbox" checked={wantsNotify(member, k.key)} disabled={busy === k.key}
              onChange={(e) => toggle(k.key, e.target.checked)}
              aria-label={k.label} style={{ width: '18px', height: '18px', flexShrink: 0, accentColor: 'var(--accent-start)' }} />
            <span style={{ minWidth: 0 }}>
              <span className="ui-item-title" style={{ display: 'block', fontSize: '0.9rem' }}>{k.label}</span>
              <span className="ui-card-subtitle" style={{ display: 'block' }}>{k.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
