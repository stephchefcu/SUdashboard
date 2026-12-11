import { useState } from 'react';
import { LuShieldCheck } from 'react-icons/lu';
import { usePeople, useWork, useActions } from '../../context/DataContext';
import { useNotify } from '../../context/NotificationContext';
import { CardHeader } from '../ui';
import { needsApproval, LIVE_STATUS } from '../../utils/permissions';

/**
 * Settings → Approvals (settings/approvals): per type, whether members propose
 * and a manager or admin approves, or members publish directly. Missing = on.
 * Turning one off offers to approve what is already waiting.
 */
export default function ApprovalsCard() {
  const { settings = {} } = usePeople();
  const { projects = [], events = [], meetings = [] } = useWork();
  const { saveSetting, saveProject, saveEvent, saveMeeting } = useActions();
  const { notify, confirm } = useNotify();
  const [busy, setBusy] = useState('');

  const TYPES = [
    { key: 'projects', label: 'Projects', hint: 'Internal work — only the people who join see it.', list: projects, save: saveProject },
    { key: 'events', label: 'Events', hint: 'Announced to every member on Telegram.', list: events, save: saveEvent },
    { key: 'meetings', label: 'Meetings', hint: 'Only the invited attendees see it.', list: meetings, save: saveMeeting },
  ];

  const setApproval = async (t, required) => {
    setBusy(t.key);
    try {
      await saveSetting('approvals', { [t.key]: required });
      notify(`${t.label}: ${required ? 'members propose, a manager or admin approves' : 'members publish directly'}.`, 'success');
      if (!required) {
        const waiting = (t.list || []).filter((x) => x && x.status === 'proposed');
        if (waiting.length > 0 && await confirm({
          title: `Approve the ${waiting.length} waiting ${t.label.toLowerCase()} proposal${waiting.length === 1 ? '' : 's'} too?`,
          message: 'Approval is off now, so new ones go live directly. The ones already waiting can go live as well — or stay to be approved one by one.',
          confirmText: 'Approve them',
          cancelText: 'Leave them',
        })) {
          for (const item of waiting) await t.save({ ...item, status: LIVE_STATUS[t.key] }); // eslint-disable-line no-await-in-loop
          notify(`Approved ${waiting.length} waiting ${t.label.toLowerCase()}.`, 'success');
        }
      }
    } catch (err) {
      console.error(err);
      notify('Could not save the setting.', 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="ui-card ui-card-lg" style={{ display: 'flex', flexDirection: 'column' }}>
      <CardHeader icon={LuShieldCheck} subtitle="What members must propose before it goes live">Approvals</CardHeader>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {TYPES.map((t) => {
          const required = needsApproval(settings, t.key);
          return (
            <label key={t.key} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 14px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', cursor: 'pointer' }}>
              <input type="checkbox" checked={required} disabled={busy === t.key} onChange={(e) => setApproval(t, e.target.checked)}
                aria-label={`${t.label} need approval`} style={{ width: '18px', height: '18px', accentColor: 'var(--accent-start)' }} />
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: '0.9rem', fontWeight: 650, color: 'var(--text-primary)' }}>
                  {t.label} {required ? 'need approval' : '— members publish directly'}
                </span>
                <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)' }}>{t.hint}</span>
              </span>
            </label>
          );
        })}
      </div>
      <p style={{ margin: '12px 0 0', fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
        Admins never need approval. When approval is off, a member&apos;s new item goes live at once in their own name. Saved as soon as you tick or untick.
      </p>
    </div>
  );
}
