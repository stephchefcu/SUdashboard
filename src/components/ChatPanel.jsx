import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { LuSend, LuImage, LuTrash2, LuX, LuMessageCircle, LuChartBar } from 'react-icons/lu';
import PollCard from './PollCard';
import { useSession, usePeople, useActions } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { compressImage, getInitials } from '../utils/helpers';
import { isChatMember, chatPeople, findMentions, formatMessageTime, MAX_TEXT, PHOTO_MAX_CHARS, CHAT_PAGE } from '../utils/chat';

// A project's or event's chat. Only its people can read or post (enforced by
// the rules; isChatMember mirrors them for the UI). New messages notify the
// others on Telegram (chatMessageSent); @Name mentions always notify.
//
// Props: kind ('projects' | 'events'), item (the project/event), height,
// notMemberHint (what to tell someone who isn't in it, e.g. "Join the project…"),
// notMemberAction (optional button: { label, onClick }).

const GROUP_MS = 5 * 60 * 1000;

function MessageText({ text, mentionNames }) {
  if (!mentionNames.length) return text;
  const re = new RegExp(`(${mentionNames.map((n) => `@${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).join('|')})`, 'gi');
  return String(text).split(re).map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part));
}

export default function ChatPanel({ kind, item, height = 420, notMemberHint, notMemberAction }) {
  const { currentUser } = useSession();
  const { members = [] } = usePeople();
  // Who wrote a message: their member record (by account id), not the message's
  // self-reported authorName — a modified client could post as anyone.
  const nameOf = (m) => {
    const who = members.find((x) => x && (x.uid === m.author || x.id === m.author));
    return who?.name || (who ? '' : m.authorName) || '';
  };
  const { subscribeChat, sendChatMessage, deleteChatMessage, markChatSeen } = useActions();
  const { notify, confirm } = useNotify();
  const id = item?.id;
  const canChat = isChatMember(kind, item, currentUser);
  const people = useMemo(() => chatPeople(kind, item, members), [kind, item, members]);

  const [messages, setMessages] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState('');
  const [sending, setSending] = useState(false);
  const [lightbox, setLightbox] = useState('');
  // Poll composer: null = closed, else { question, options[] }.
  const [pollDraft, setPollDraft] = useState(null);
  const [sendingPoll, setSendingPoll] = useState(false);
  const [mentionQuery, setMentionQuery] = useState(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const nearBottom = useRef(true);

  // Retries a refused subscription a few times: right after "I'm going" / Join
  // the app already shows you in, but the server may not have the change yet.
  const [attempt, setAttempt] = useState(0);
  // How many of the newest messages to load; "Load earlier messages" raises it.
  const [count, setCount] = useState(CHAT_PAGE);
  // Set while older messages are loading, to keep the reader's place on screen.
  const keepPlace = useRef(null);
  useEffect(() => { setAttempt(0); setCount(CHAT_PAGE); }, [kind, id, canChat]);
  const shownChat = useRef('');
  useEffect(() => {
    if (!canChat || !id) return undefined;
    // A different chat starts blank; loading more of this one keeps what's shown.
    if (shownChat.current !== `${kind}/${id}`) { shownChat.current = `${kind}/${id}`; setMessages(null); }
    setLoadError('');
    let retry;
    const unsub = subscribeChat(kind, id, (list, err) => {
      if (err) {
        if (attempt < 3) retry = setTimeout(() => setAttempt((a) => a + 1), 1200 * 2 ** attempt);
        else { setLoadError('Could not load this chat.'); setMessages([]); }
        return;
      }
      setMessages(list || []);
    }, count);
    return () => { clearTimeout(retry); if (unsub) unsub(); };
  }, [kind, id, canChat, subscribeChat, attempt, count]);
  const hasEarlier = (messages?.length || 0) >= count;
  const loadEarlier = () => {
    const el = listRef.current;
    if (el) keepPlace.current = { height: el.scrollHeight, top: el.scrollTop };
    setCount((c) => c + CHAT_PAGE);
  };

  // Seen = the newest message has been on screen. Re-marked as messages arrive.
  const lastId = messages?.length ? messages[messages.length - 1].id : '';
  useEffect(() => {
    if (!canChat || !id || messages == null) return;
    if (document.visibilityState === 'visible') markChatSeen(kind, id);
  }, [kind, id, canChat, lastId, messages, markChatSeen]);

  // Keep the view pinned to the newest message unless the reader scrolled up.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (keepPlace.current) {
      // Older messages were added above: stay on the message the reader was at.
      el.scrollTop = el.scrollHeight - keepPlace.current.height + keepPlace.current.top;
      keepPlace.current = null;
    } else if (nearBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);
  const onScroll = () => {
    const el = listRef.current;
    if (el) nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const updateMentionQuery = (value, caret) => {
    const m = /(?:^|\s)@([\p{L}\p{N}'’-]*(?: [\p{L}\p{N}'’-]*)?)$/u.exec(value.slice(0, caret));
    setMentionQuery(m ? m[1].toLowerCase() : null);
  };
  const mentionOptions = useMemo(() => {
    if (mentionQuery == null) return [];
    return people
      .filter((p) => p.id !== currentUser?.id && String(p.name || '').toLowerCase().startsWith(mentionQuery))
      .slice(0, 6);
  }, [mentionQuery, people, currentUser?.id]);
  const insertMention = (p) => {
    const el = inputRef.current;
    const caret = el ? el.selectionStart : text.length;
    const before = text.slice(0, caret).replace(/@[^@]*$/, `@${p.name} `);
    const next = before + text.slice(caret);
    setText(next);
    setMentionQuery(null);
    requestAnimationFrame(() => { if (el) { el.focus(); el.selectionStart = el.selectionEnd = before.length; } });
  };

  const handlePhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setPhoto(await compressImage(file, 1000, 0.75, { maxChars: PHOTO_MAX_CHARS }));
    } catch (err) {
      notify(err?.message || 'Could not use this photo.', 'error');
    }
  };

  const send = useCallback(async () => {
    const body = text.trim();
    if ((!body && !photo) || sending) return;
    setSending(true);
    try {
      nearBottom.current = true;
      await sendChatMessage(kind, id, { text: body, photo, mentions: findMentions(body, people.filter((p) => p.id !== currentUser?.id)) });
      setText('');
      setPhoto('');
      setMentionQuery(null);
    } catch (err) {
      console.error('send chat message failed:', err);
      notify(err?.code === 'permission-denied' ? "You can't post in this chat." : 'Message not sent. Check your connection and try again.', 'error');
    } finally {
      setSending(false);
    }
  }, [text, photo, sending, sendChatMessage, kind, id, people, currentUser?.id, notify]);

  const pollOptions = (pollDraft?.options || []).map((o) => o.trim()).filter(Boolean);
  const pollReady = !!pollDraft && pollDraft.question.trim() !== '' && pollOptions.length >= 2;
  const sendPoll = async () => {
    if (!pollReady || sendingPoll) return;
    setSendingPoll(true);
    try {
      nearBottom.current = true;
      await sendChatMessage(kind, id, { poll: { question: pollDraft.question.trim().slice(0, 200), options: pollOptions.slice(0, 6).map((o) => o.slice(0, 80)) } });
      setPollDraft(null);
    } catch (err) {
      console.error('send poll failed:', err);
      notify('Poll not sent. Check your connection and try again.', 'error');
    } finally {
      setSendingPoll(false);
    }
  };

  const onKeyDown = (e) => {
    if (mentionOptions.length && (e.key === 'Enter' || e.key === 'Tab')) {
      e.preventDefault();
      insertMention(mentionOptions[0]);
      return;
    }
    if (e.key === 'Escape') { setMentionQuery(null); return; }
    // Enter sends on a keyboard; on phones Enter is a new line and the button sends.
    const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
    if (e.key === 'Enter' && !e.shiftKey && !coarse) {
      e.preventDefault();
      send();
    }
  };

  const remove = async (m) => {
    const ok = await confirm({ title: 'Delete this message?', message: 'It will be removed for everyone in the chat.', confirmText: 'Delete' });
    if (!ok) return;
    try {
      await deleteChatMessage(kind, id, m.id);
    } catch {
      notify('Could not delete the message.', 'error');
    }
  };

  if (!item) return null;

  if (!canChat) {
    return (
      <div style={{ border: '1px dashed var(--border-subtle)', borderRadius: 'var(--radius-card)', padding: '22px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
        <LuMessageCircle size={22} style={{ color: 'var(--text-muted)', marginBottom: '6px' }} />
        <div>{notMemberHint || 'Only the people in this can see its chat.'}</div>
        {notMemberAction && (
          <button type="button" className="btn-primary" onClick={notMemberAction.onClick} style={{ marginTop: '12px', padding: '8px 16px', fontSize: '0.82rem' }}>
            {notMemberAction.label}
          </button>
        )}
      </div>
    );
  }

  const mentionNamesFor = (m) => (Array.isArray(m.mentions) ? m.mentions : [])
    .map((uid) => members.find((x) => x.id === uid)?.name).filter(Boolean);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-card)', background: 'var(--bg-card)', overflow: 'hidden' }}>
      <div ref={listRef} onScroll={onScroll} aria-live="polite"
        style={{ height, overflowY: 'auto', padding: '14px', display: 'flex', flexDirection: 'column', gap: '2px', background: 'var(--bg-secondary)' }}>
        {messages == null ? (
          <div style={{ margin: 'auto', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Loading chat…</div>
        ) : loadError ? (
          <div style={{ margin: 'auto', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>{loadError}</div>
        ) : messages.length === 0 ? (
          <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem', maxWidth: '280px' }}>
            <LuMessageCircle size={24} style={{ marginBottom: '6px' }} />
            <div>No messages yet. Say hi to the team — type <strong>@</strong> to mention someone.</div>
          </div>
        ) : (<>
          {hasEarlier && (
            <button type="button" className="ui-link" onClick={loadEarlier} style={{ alignSelf: 'center', margin: '0 0 8px', fontSize: '0.8rem' }}>
              Load earlier messages
            </button>
          )}
          {messages.map((m, i) => {
          const mine = m.author === currentUser?.id;
          const prev = messages[i - 1];
          const grouped = prev && prev.author === m.author && m.createdAt - prev.createdAt < GROUP_MS;
          const canDelete = mine || currentUser?.isAdmin;
          return (
            <div key={m.id} className="chat-row" style={{ display: 'flex', flexDirection: mine ? 'row-reverse' : 'row', alignItems: 'flex-end', gap: '8px', marginTop: grouped ? '2px' : '10px' }}>
              <div style={{ width: '28px', flexShrink: 0 }}>
                {!mine && !grouped && (
                  <div title={nameOf(m)} style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', fontSize: '0.68rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                    {(() => { const a = members.find((x) => x.id === m.author)?.avatar; return a ? <img src={a} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : getInitials(nameOf(m) || '?'); })()}
                  </div>
                )}
              </div>
              <div style={{ maxWidth: 'min(78%, 520px)', display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start' }}>
                {!grouped && (
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', margin: '0 4px 3px' }}>
                    {!mine && <strong style={{ color: 'var(--text-secondary)' }}>{nameOf(m) || 'Member'} · </strong>}
                    {formatMessageTime(m.createdAt)}
                    {m.via === 'telegram' && <span title="Sent as a reply from Telegram"> · via Telegram</span>}
                  </div>
                )}
                <div style={{ position: 'relative', background: mine ? 'var(--accent-start)' : 'var(--bg-card)', color: mine ? '#fff' : 'var(--text-primary)', border: mine ? 'none' : '1px solid var(--border-subtle)', borderRadius: 'var(--radius-card)', padding: (m.text || m.poll) ? '8px 12px' : '4px', fontSize: '0.88rem', lineHeight: 1.4, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', opacity: m.pending ? 0.7 : 1 }}>
                  {m.photo && (
                    <button type="button" onClick={() => setLightbox(m.photo)} style={{ display: 'block', padding: 0, border: 'none', background: 'none', cursor: 'zoom-in', marginBottom: m.text ? '6px' : 0 }}>
                      <img src={m.photo} alt="Shared photo" style={{ display: 'block', maxWidth: '240px', maxHeight: '240px', borderRadius: 'var(--radius-md)', objectFit: 'cover' }} />
                    </button>
                  )}
                  {m.poll && <PollCard kind={kind} chatId={id} message={m} mine={mine} />}
                  {m.text && <MessageText text={m.text} mentionNames={mentionNamesFor(m)} />}
                </div>
              </div>
              {canDelete && !m.pending && (
                <button type="button" className="chat-delete" onClick={() => remove(m)} title="Delete message" aria-label="Delete message"
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px', alignSelf: 'center' }}>
                  <LuTrash2 size={13} />
                </button>
              )}
            </div>
          );
          })}
        </>)}
      </div>

      <div style={{ borderTop: '1px solid var(--border-subtle)', padding: '10px', position: 'relative' }}>
        {mentionOptions.length > 0 && (
          <div role="listbox" style={{ position: 'absolute', bottom: '100%', left: '10px', right: '10px', marginBottom: '4px', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-md)', overflow: 'hidden', zIndex: 5 }}>
            {mentionOptions.map((p) => (
              <button key={p.id} type="button" role="option" onMouseDown={(e) => { e.preventDefault(); insertMention(p); }}
                style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 12px', background: 'none', border: 'none', color: 'var(--text-primary)', fontSize: '0.85rem', cursor: 'pointer' }}>
                <strong>{p.name}</strong> <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>{p.department || ''}</span>
              </button>
            ))}
          </div>
        )}
        {pollDraft && (
          <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '10px', marginBottom: '8px', background: 'var(--bg-secondary)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <input className="form-input" autoFocus maxLength={200} placeholder="Ask a question — e.g. Which day works for the meeting?"
              value={pollDraft.question} onChange={(e) => setPollDraft((d) => ({ ...d, question: e.target.value }))} style={{ margin: 0 }} />
            {pollDraft.options.map((o, i) => (
              <div key={i} style={{ display: 'flex', gap: '6px' }}>
                <input className="form-input" maxLength={80} placeholder={`Option ${i + 1}`} value={o}
                  onChange={(e) => setPollDraft((d) => ({ ...d, options: d.options.map((x, j) => (j === i ? e.target.value : x)) }))} style={{ margin: 0, flex: 1 }} />
                {pollDraft.options.length > 2 && (
                  <button type="button" aria-label={`Remove option ${i + 1}`} onClick={() => setPollDraft((d) => ({ ...d, options: d.options.filter((_, j) => j !== i) }))}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><LuX size={14} /></button>
                )}
              </div>
            ))}
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              {pollDraft.options.length < 6 && (
                <button type="button" className="btn-manage-depts" style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                  onClick={() => setPollDraft((d) => ({ ...d, options: [...d.options, ''] }))}>+ Add option</button>
              )}
              <span style={{ flex: 1 }} />
              <button type="button" className="btn-secondary" style={{ padding: '6px 12px' }} onClick={() => setPollDraft(null)}>Cancel</button>
              <button type="button" className="btn-primary" style={{ padding: '6px 14px' }} disabled={!pollReady || sendingPoll} onClick={sendPoll}>
                {sendingPoll ? 'Sending…' : 'Send poll'}
              </button>
            </div>
          </div>
        )}
        {photo && (
          <div style={{ display: 'inline-flex', position: 'relative', marginBottom: '8px' }}>
            <img src={photo} alt="Photo to send" style={{ height: '64px', borderRadius: 'var(--radius-md)' }} />
            <button type="button" onClick={() => setPhoto('')} aria-label="Remove photo"
              style={{ position: 'absolute', top: '-6px', right: '-6px', width: '20px', height: '20px', borderRadius: '50%', border: 'none', background: 'var(--text-primary)', color: 'var(--bg-card)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
              <LuX size={12} />
            </button>
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px' }}>
          <button type="button" title="Create a poll" aria-label="Create a poll" onClick={() => setPollDraft((d) => (d ? null : { question: '', options: ['', ''] }))}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: pollDraft ? 'var(--accent-start)' : 'var(--text-secondary)', padding: '8px', display: 'flex', borderRadius: 'var(--radius-md)' }}>
            <LuChartBar size={18} />
          </button>
          <label title="Add a photo" style={{ cursor: 'pointer', color: 'var(--text-secondary)', padding: '8px', display: 'flex', borderRadius: 'var(--radius-md)' }}>
            <LuImage size={18} />
            <input type="file" accept="image/*" onChange={handlePhoto} style={{ display: 'none' }} />
          </label>
          <textarea
            ref={inputRef}
            value={text}
            maxLength={MAX_TEXT}
            rows={1}
            placeholder="Write a message… (@ to mention)"
            onChange={(e) => { setText(e.target.value); updateMentionQuery(e.target.value, e.target.selectionStart); }}
            onKeyDown={onKeyDown}
            onBlur={() => setTimeout(() => setMentionQuery(null), 150)}
            className="form-input"
            style={{ flex: 1, resize: 'none', minHeight: '38px', maxHeight: '120px', margin: 0, fontSize: '0.88rem', lineHeight: 1.4, fieldSizing: 'content' }}
          />
          <button type="button" className="btn-primary" onClick={send} disabled={sending || (!text.trim() && !photo)} aria-label="Send"
            style={{ padding: '9px 14px' }}>
            <LuSend size={16} />
          </button>
        </div>
      </div>

      {lightbox && (
        <div role="dialog" aria-label="Photo" onClick={() => setLightbox('')}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', cursor: 'zoom-out' }}>
          <img src={lightbox} alt="Shared photo, full size" style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: 'var(--radius-md)' }} />
        </div>
      )}
    </div>
  );
}
