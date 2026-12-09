import { givenName } from '../utils/names';
import { useState } from 'react';
import { useSession, useWork, useActions } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import Modal from './Modal';
import { kudosId, canThank, MAX_KUDOS_MESSAGE } from '../utils/kudos';

/**
 * "🙏 Thank" — kudos to `member` for an item (or in general). Shows "Thanked ✓"
 * once sent; the same thanks can only be sent once (rules pin the id).
 * Props: member, kind ('projects'|'tasks'|'events'|'general'), itemId,
 * itemTitle, compact (small pill for cards), label.
 */
export default function ThankButton({ member, kind, itemId, itemTitle = '', compact = false, label, className }) {
  const { currentUser } = useSession();
  const { kudos = [] } = useWork();
  const { sendKudos } = useActions();
  const { notify } = useNotify();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  if (!canThank(currentUser, member) || !sendKudos) return null;
  const id = kudosId(currentUser.id, member.id, kind, itemId);
  const done = kudos.some((k) => k.id === id);
  const first = givenName(member.name, 'them');

  const send = async () => {
    setSending(true);
    try {
      await sendKudos({ to: member.id, kind, itemId, itemTitle, message });
      notify(`Thanks sent to ${first} 🙏`, 'success');
      setOpen(false);
      setMessage('');
    } catch (err) {
      notify(err?.code === 'permission-denied' ? `You've already thanked ${first} for this.` : 'Could not send your thanks. Try again.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <button type="button" className={className || `ui-pill-btn${compact ? ' is-compact' : ''}`} disabled={done}
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        title={done ? `You thanked ${first}` : `Thank ${first}${itemTitle ? ` for ${itemTitle}` : ''}`}>
        {done ? 'Thanked ✓' : (label || '🙏 Thank')}
      </button>
      <Modal isOpen={open} onClose={() => setOpen(false)} title={`Thank ${member.name || first}`}>
        <div className="modal-body" style={{ minWidth: 'min(420px, 80vw)' }} onClick={(e) => e.stopPropagation()}>
          <p style={{ margin: '0 0 10px', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
            {itemTitle ? <>For <strong>{itemTitle}</strong>. </> : null}
            {first} sees it on their profile{member.telegramChatId ? ' and gets a Telegram message' : ''}.
          </p>
          <textarea className="form-input" rows={3} maxLength={MAX_KUDOS_MESSAGE} value={message}
            onChange={(e) => setMessage(e.target.value)} placeholder="Add a few words (optional) — e.g. “the posters looked amazing”"
            style={{ width: '100%', resize: 'vertical' }} />
          <div className="form-actions" style={{ marginTop: '12px' }}>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button type="button" className="btn-primary" disabled={sending} onClick={send}>{sending ? 'Sending…' : '🙏 Send thanks'}</button>
          </div>
        </div>
      </Modal>
    </>
  );
}
