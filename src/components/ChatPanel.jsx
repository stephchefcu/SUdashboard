import { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';
import { LuSend, LuImage, LuTrash2, LuX, LuMessageCircle, LuChartBar, LuPlus, LuArrowDown, LuCopy, LuListPlus, LuSquareCheck } from 'react-icons/lu';
import PollCard from './PollCard';
import { Avatar } from './ui';
import { useSession, usePeople, useActions } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { compressImage } from '../utils/helpers';
import { storageReady, uploadChatPhoto, chatPhotoUrl, deleteChatPhoto } from '../firebase/chatPhotos';
import {
  isChatMember, chatPeople, findMentions, messageParts, dayLabel, sameDay, clockTime, fullTime,
  MAX_TEXT, PHOTO_MAX_CHARS, CHAT_PAGE,
} from '../utils/chat';

// A project's or event's chat. Only its people can read or post (enforced by
// the rules; isChatMember mirrors them for the UI). New messages notify the
// others on Telegram (chatMessageSent); @Name mentions always notify.
// Styles: "CHAT" in index.css.
//
// Props: kind ('projects' | 'events'), item (the project/event),
// height (px of the message list) or fill (the panel fills the screen height —
// the project's Chat tab), notMemberHint (what to tell someone who isn't in it,
// e.g. "Join the project…"), notMemberAction (optional button: { label, onClick }).
// Projects only: tasks (the board's tasks), onMakeTask(message, authorName)
// ("Make a task" on a message — the page opens its task form) and onOpenTasks
// (the "Task" chip under a message that became one, via task.fromMessage).

const GROUP_MS = 5 * 60 * 1000;
const LONG_PRESS_MS = 450;
const AVATARS_SHOWN = 5;

// A photo kept in Cloud Storage goes up at this size; an inline one (no
// Storage, or the upload failed) must fit PHOTO_MAX_CHARS.
const STORED_PHOTO = [1600, 0.82, { maxChars: 2400000 }];
const INLINE_PHOTO = [1000, 0.75, { maxChars: PHOTO_MAX_CHARS }];

/** A stored chat photo: looks up its URL (cached), then shows it. */
function StoredPhoto({ path, onOpen, onLoad }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    chatPhotoUrl(path).then((u) => { if (live) setSrc(u); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [path]);
  if (failed) return <span className="chat-photo is-missing">Photo unavailable</span>;
  return (
    <button type="button" className="chat-photo" onClick={() => src && onOpen(src)} aria-label="Open photo" disabled={!src}>
      {src ? <img src={src} alt="Shared photo" onLoad={onLoad} /> : <span className="chat-photo-wait" aria-hidden="true" />}
    </button>
  );
}

/** A message's text: links clickable, @mentions bold, mentions of you highlighted. */
function MessageText({ text, mentions }) {
  return messageParts(text, mentions).map((p, i) => {
    if (p.type === 'link') return <a key={i} className="chat-link" href={p.href} target="_blank" rel="noopener noreferrer">{p.value}</a>;
    if (p.type === 'mention') return <strong key={i} className={p.me ? 'chat-mention is-me' : 'chat-mention'}>{p.value}</strong>;
    return p.value;
  });
}

/** A shared photo, full size. Esc, the ✕ or a click outside the photo closes it. */
function Lightbox({ src, onClose }) {
  const closeRef = useRef(null);
  useEffect(() => {
    const back = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); back?.focus?.(); };
  }, [onClose]);
  // In <body>, like Modal: inside the page it can't cover the side menu.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Photo" className="chat-lightbox" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <button ref={closeRef} type="button" className="chat-lightbox-close" onClick={onClose} aria-label="Close photo"><LuX size={22} /></button>
      <img src={src} alt="Shared photo, full size" />
    </div>,
    document.body,
  );
}

/** Phones: what a long press on a message offers. */
function MessageSheet({ message, canDelete, onCopy, onDelete, onMakeTask, onClose }) {
  const firstRef = useRef(null);
  useEffect(() => {
    firstRef.current?.focus();
    // Caught first and stopped: Esc closes the menu, not the dialog behind it.
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return createPortal(
    <div className="chat-sheet-backdrop" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Message" className="chat-sheet" onClick={(e) => e.stopPropagation()}>
        {message.text && <button ref={firstRef} type="button" className="chat-sheet-item" onClick={onCopy}><LuCopy size={18} /> Copy text</button>}
        {onMakeTask && <button type="button" className="chat-sheet-item" onClick={onMakeTask}><LuListPlus size={18} /> Make a task</button>}
        {canDelete && <button ref={message.text ? undefined : firstRef} type="button" className="chat-sheet-item is-danger" onClick={onDelete}><LuTrash2 size={18} /> Delete message</button>}
        <button type="button" className="chat-sheet-item is-cancel" onClick={onClose}>Cancel</button>
      </div>
    </div>,
    document.body,
  );
}

export default function ChatPanel({ kind, item, height = 420, fill = false, notMemberHint, notMemberAction, tasks, onMakeTask, onOpenTasks }) {
  const { currentUser } = useSession();
  const { members = [] } = usePeople();
  const { subscribeChat, sendChatMessage, deleteChatMessage, markChatSeen } = useActions();
  const { notify, confirm } = useNotify();
  const id = item?.id;
  const canChat = isChatMember(kind, item, currentUser);
  const people = useMemo(() => chatPeople(kind, item, members), [kind, item, members]);
  // Who wrote a message: their member record (by account id), not the message's
  // self-reported authorName — a modified client could post as anyone.
  const memberOf = useMemo(() => {
    const map = new Map();
    members.forEach((m) => { if (m) { map.set(String(m.id), m); if (m.uid) map.set(String(m.uid), m); } });
    return (accountId) => map.get(String(accountId));
  }, [members]);
  const nameOf = (m) => { const who = memberOf(m.author); return who?.name || (who ? '' : m.authorName) || ''; };
  // Messages that became a task (task.fromMessage), for the "Task" chip.
  const taskFor = useMemo(() => new Map((tasks || []).filter((t) => t?.fromMessage).map((t) => [String(t.fromMessage), t])), [tasks]);
  const me = memberOf(currentUser?.id);
  const myIds = useMemo(() => [currentUser?.id, me?.id].filter(Boolean).map(String), [currentUser?.id, me?.id]);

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
  const [mentionIndex, setMentionIndex] = useState(0);
  const [attachOpen, setAttachOpen] = useState(false);
  const [sheetFor, setSheetFor] = useState(null);
  // Stable, so the viewer / menu don't re-run their focus handling on every new message.
  const closeLightbox = useCallback(() => setLightbox(''), []);
  const closeSheet = useCallback(() => setSheetFor(null), []);
  const rootRef = useRef(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const fileRef = useRef(null);
  const photoFile = useRef(null); // the original, to make a smaller inline copy if the upload fails
  const nearBottom = useRef(true);
  const [atBottom, setAtBottom] = useState(true);
  // The newest message the reader has seen at the bottom; anything after it
  // (from others) while they're scrolled up is "new".
  const [seenId, setSeenId] = useState('');
  const uid = useId();
  const listboxId = `${uid}-mentions`;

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

  // The project's Chat tab: bring the whole panel on screen, typing box at the bottom.
  useEffect(() => {
    if (!fill || !canChat) return;
    const el = rootRef.current;
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'end' });
  }, [fill, canChat]);

  // Seen = the newest message has been on screen. Re-marked as messages arrive.
  const lastId = messages?.length ? messages[messages.length - 1].id : '';
  useEffect(() => {
    if (!canChat || !id || messages == null) return;
    if (document.visibilityState === 'visible') markChatSeen(kind, id);
  }, [kind, id, canChat, lastId, messages, markChatSeen]);

  // Keep the view pinned to the newest message unless the reader scrolled up.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (keepPlace.current) {
      // Older messages were added above: stay on the message the reader was at.
      el.scrollTop = el.scrollHeight - keepPlace.current.height + keepPlace.current.top;
      keepPlace.current = null;
    } else if (nearBottom.current) {
      el.scrollTop = el.scrollHeight;
      setSeenId(lastId);
    }
  }, [messages, lastId]);
  // A photo that finishes loading (or the panel resizing) mustn't push the
  // newest message out of view while the reader is at the bottom.
  const stayAtBottom = () => {
    const el = listRef.current;
    if (el && nearBottom.current && !keepPlace.current) el.scrollTop = el.scrollHeight;
  };
  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => stayAtBottom());
    ro.observe(el);
    return () => ro.disconnect();
  }, [canChat]); // eslint-disable-line react-hooks/exhaustive-deps
  // Only the reader's own scrolling (wheel, touch, keys, scrollbar) unpins the
  // view from the newest message; a scroll the page caused — content growing
  // as a photo loads — keeps it pinned.
  const userScrolledAt = useRef(0);
  const userScrolling = () => { userScrolledAt.current = Date.now(); };
  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    if (nearBottom.current && !keepPlace.current && Date.now() - userScrolledAt.current > 1000) {
      el.scrollTop = el.scrollHeight;
      return;
    }
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    nearBottom.current = bottom;
    if (bottom !== atBottom) setAtBottom(bottom);
    if (bottom && seenId !== lastId) setSeenId(lastId);
  };
  const jumpToLatest = () => {
    const el = listRef.current;
    if (!el) return;
    nearBottom.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };
  const unseen = useMemo(() => {
    if (!messages?.length || atBottom) return 0;
    const from = messages.findIndex((m) => m.id === seenId);
    if (from < 0) return 0;
    return messages.slice(from + 1).filter((m) => !myIds.includes(String(m.author))).length;
  }, [messages, seenId, atBottom, myIds]);

  const updateMentionQuery = (value, caret) => {
    const m = /(?:^|\s)@([\p{L}\p{N}'’-]*(?: [\p{L}\p{N}'’-]*)?)$/u.exec(value.slice(0, caret));
    setMentionQuery(m ? m[1].toLowerCase() : null);
    setMentionIndex(0);
  };
  const mentionOptions = useMemo(() => {
    if (mentionQuery == null) return [];
    return people
      .filter((p) => {
        if (myIds.includes(String(p.id))) return false;
        // "@Shah" finds "Anvarova Shahnoza": the whole name or any word of it.
        const name = String(p.name || '').toLowerCase();
        return name.startsWith(mentionQuery) || name.split(/\s+/).some((w) => w.startsWith(mentionQuery));
      })
      .slice(0, 6);
  }, [mentionQuery, people, myIds]);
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
      setPhoto(await compressImage(file, ...(storageReady() ? STORED_PHOTO : INLINE_PHOTO)));
      photoFile.current = file;
    } catch (err) {
      notify(err?.message || 'Could not use this photo.', 'error');
    }
  };
  const pickPhoto = () => { setAttachOpen(false); fileRef.current?.click(); };
  const togglePoll = () => { setAttachOpen(false); setPollDraft((d) => (d ? null : { question: '', options: ['', ''] })); };

  const send = useCallback(async () => {
    const body = text.trim();
    if ((!body && !photo) || sending) return;
    setSending(true);
    let photoPath = '';
    try {
      nearBottom.current = true;
      let inline = photo;
      if (photo && storageReady()) {
        try {
          photoPath = await uploadChatPhoto(kind, id, currentUser?.id, photo);
          inline = '';
        } catch (err) {
          console.warn('photo upload failed, sending it inline:', err?.code || err?.message || err);
          if (photo.length > PHOTO_MAX_CHARS) inline = await compressImage(photoFile.current, ...INLINE_PHOTO);
        }
      }
      await sendChatMessage(kind, id, { text: body, photo: inline, photoPath, mentions: findMentions(body, people.filter((p) => !myIds.includes(String(p.id)))) });
      setText('');
      setPhoto('');
      photoFile.current = null;
      setMentionQuery(null);
    } catch (err) {
      if (photoPath) deleteChatPhoto(photoPath); // the message wasn't posted — don't leave its photo behind
      console.error('send chat message failed:', err);
      notify(err?.code === 'permission-denied' ? "You can't post in this chat." : 'Message not sent. Check your connection and try again.', 'error');
    } finally {
      setSending(false);
    }
  }, [text, photo, sending, sendChatMessage, kind, id, currentUser?.id, people, myIds, notify]);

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
    if (mentionOptions.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = mentionOptions.length;
        setMentionIndex((i) => (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        insertMention(mentionOptions[Math.min(mentionIndex, mentionOptions.length - 1)]);
        return;
      }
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
    setSheetFor(null);
    const ok = await confirm({ title: 'Delete this message?', message: 'It will be removed for everyone in the chat.', confirmText: 'Delete' });
    if (!ok) return;
    try {
      await deleteChatMessage(kind, id, m.id, m.photoPath);
    } catch {
      notify('Could not delete the message.', 'error');
    }
  };
  const copy = async (m) => {
    setSheetFor(null);
    try { await navigator.clipboard.writeText(m.text || ''); notify('Copied.', 'success'); } catch { notify('Could not copy the text.', 'error'); }
  };

  // Long press (touch) opens the message's menu; the click that ends it is swallowed.
  const press = useRef(null);
  const pressed = useRef(false);
  const canDeleteMsg = (m) => !m.pending && (myIds.includes(String(m.author)) || currentUser?.isAdmin === true);
  const canTask = (m) => !!onMakeTask && !m.pending && !!m.text;
  const makeTask = (m) => { setSheetFor(null); onMakeTask(m, nameOf(m)); };
  const hasMenu = (m) => !m.pending && (!!m.text || canDeleteMsg(m));
  const pressHandlers = (m) => (hasMenu(m) ? {
    onPointerDown: (e) => {
      if (e.pointerType !== 'touch') return;
      pressed.current = false;
      const start = { x: e.clientX, y: e.clientY };
      clearTimeout(press.current?.timer);
      press.current = { start, timer: setTimeout(() => { pressed.current = true; navigator.vibrate?.(10); setSheetFor(m); }, LONG_PRESS_MS) };
    },
    onPointerMove: (e) => {
      const p = press.current;
      if (p && Math.hypot(e.clientX - p.start.x, e.clientY - p.start.y) > 10) { clearTimeout(p.timer); press.current = null; }
    },
    onPointerUp: () => { clearTimeout(press.current?.timer); press.current = null; },
    onPointerCancel: () => { clearTimeout(press.current?.timer); press.current = null; },
    onContextMenu: (e) => { if (window.matchMedia?.('(hover: none)').matches) e.preventDefault(); },
    onClickCapture: (e) => { if (pressed.current) { pressed.current = false; e.preventDefault(); e.stopPropagation(); } },
  } : {});
  useEffect(() => () => clearTimeout(press.current?.timer), []);

  if (!item) return null;

  if (!canChat) {
    return (
      <div className="chat-locked">
        <LuMessageCircle size={22} aria-hidden="true" />
        <div>{notMemberHint || 'Only the people in this can see its chat.'}</div>
        {notMemberAction && (
          <button type="button" className="btn-primary" onClick={notMemberAction.onClick}>{notMemberAction.label}</button>
        )}
      </div>
    );
  }

  const mentionsOf = (m) => (Array.isArray(m.mentions) ? m.mentions : [])
    .map((mid) => { const who = memberOf(mid); return who?.name ? { name: who.name, me: myIds.includes(String(who.id)) || myIds.includes(String(who.uid || '')) } : null; })
    .filter(Boolean);
  const mentionsMe = (m) => (Array.isArray(m.mentions) ? m.mentions : []).some((mid) => myIds.includes(String(mid)));
  // Same author, within 5 minutes, same day: one block.
  const joins = (a, b) => !!a && !!b && a.author === b.author && b.createdAt - a.createdAt < GROUP_MS && sameDay(a.createdAt, b.createdAt);
  const shown = people.slice(0, AVATARS_SHOWN);
  const activeOption = mentionOptions.length ? `${listboxId}-${Math.min(mentionIndex, mentionOptions.length - 1)}` : undefined;

  return (
    <div ref={rootRef} className={fill ? 'chat-panel is-fill' : 'chat-panel'} style={fill ? undefined : { '--chat-list-h': `${height}px` }}>
      <div className="chat-head">
        {people.length > 0 && (
          <span className="chat-head-people" title={people.map((p) => p.name).filter(Boolean).join(', ')}>
            {shown.map((p) => <span key={p.id} className="ui-avatar-stack"><Avatar member={p} size={24} /></span>)}
            {people.length > shown.length && <span className="chat-head-more">+{people.length - shown.length}</span>}
          </span>
        )}
        <span className="chat-head-count">{people.length === 1 ? '1 person' : `${people.length} people`}</span>
        <span className="chat-head-hint">Type <strong>@</strong> to mention someone</span>
      </div>

      <div className="chat-body">
        <div ref={listRef} onScroll={onScroll} onWheel={userScrolling} onTouchMove={userScrolling} onPointerDown={userScrolling} onKeyDown={userScrolling}
          className="chat-list" role="log" aria-label="Messages">
          {messages == null ? (
            <div className="chat-empty">Loading chat…</div>
          ) : loadError ? (
            <div className="chat-empty">{loadError}</div>
          ) : messages.length === 0 ? (
            <div className="chat-empty">
              <LuMessageCircle size={24} aria-hidden="true" />
              <div>No messages yet. Say hi to the team — type <strong>@</strong> to mention someone.</div>
            </div>
          ) : (<>
            {hasEarlier && (
              <button type="button" className="ui-link chat-earlier" onClick={loadEarlier}>Load earlier messages</button>
            )}
            {messages.map((m, i) => {
              const mine = myIds.includes(String(m.author));
              const prev = messages[i - 1];
              const next = messages[i + 1];
              const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
              const runStart = !joins(prev, m);
              const runEnd = !joins(m, next);
              const author = memberOf(m.author);
              const media = !m.text && !m.poll;
              const rowClass = ['chat-row', mine && 'is-mine', runStart && 'is-run-start', runEnd && 'is-run-end'].filter(Boolean).join(' ');
              const bubbleClass = ['chat-bubble', media && 'is-media', !mine && mentionsMe(m) && 'mentions-me', m.pending && 'is-pending'].filter(Boolean).join(' ');
              return (
                <div key={m.id} className="chat-item">
                  {newDay && <div className="chat-day"><span>{dayLabel(m.createdAt)}</span></div>}
                  <div className={rowClass}>
                    <div className="chat-gutter">
                      {!mine && runEnd && <Avatar member={author || { name: nameOf(m) }} size={28} />}
                    </div>
                    <div className="chat-stack">
                      {runStart && (
                        <div className="chat-meta">
                          {!mine && <strong>{nameOf(m) || 'Member'}</strong>}
                          <time dateTime={new Date(m.createdAt).toISOString()} title={fullTime(m.createdAt)}>{clockTime(m.createdAt)}</time>
                          {m.via === 'telegram' && <span title="Sent as a reply from Telegram">via Telegram</span>}
                        </div>
                      )}
                      <div className={bubbleClass} title={runStart ? undefined : fullTime(m.createdAt)} {...pressHandlers(m)}>
                        {m.photoPath ? (
                          <StoredPhoto path={m.photoPath} onOpen={setLightbox} onLoad={stayAtBottom} />
                        ) : m.photo && (
                          <button type="button" className="chat-photo" onClick={() => setLightbox(m.photo)} aria-label="Open photo">
                            <img src={m.photo} alt="Shared photo" onLoad={stayAtBottom} />
                          </button>
                        )}
                        {m.poll && <PollCard kind={kind} chatId={id} message={m} />}
                        {m.text && <span className="chat-text"><MessageText text={m.text} mentions={mentionsOf(m)} /></span>}
                      </div>
                      {taskFor.get(String(m.id)) && (() => {
                        const t = taskFor.get(String(m.id));
                        const who = t.assignedTo ? (memberOf(t.assignedTo)?.name || '') : '';
                        const isDone = String(t.status || '').toLowerCase() === 'done';
                        return (
                          <button type="button" className={isDone ? 'chat-task-chip is-done' : 'chat-task-chip'} onClick={onOpenTasks}
                            title={`Task: ${t.title}`}>
                            <LuSquareCheck size={13} aria-hidden="true" />
                            {isDone ? 'Task done' : 'Task'}{who ? ` · ${who}` : ''}
                          </button>
                        );
                      })()}
                    </div>
                    {canTask(m) && (
                      <button type="button" className="chat-act" onClick={() => makeTask(m)} title="Make a task" aria-label="Make a task">
                        <LuListPlus size={15} />
                      </button>
                    )}
                    {canDeleteMsg(m) && (
                      <button type="button" className="chat-delete" onClick={() => remove(m)} title="Delete message" aria-label="Delete message">
                        <LuTrash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </>)}
        </div>
        {!atBottom && messages?.length > 0 && (
          <button type="button" className={unseen ? 'chat-jump has-new' : 'chat-jump'} onClick={jumpToLatest}>
            <LuArrowDown size={15} aria-hidden="true" />
            {unseen ? `${unseen} new message${unseen === 1 ? '' : 's'}` : 'Latest'}
          </button>
        )}
      </div>

      <div className="chat-compose">
        {mentionOptions.length > 0 && (
          <div role="listbox" id={listboxId} aria-label="Mention someone" className="chat-mentions">
            {mentionOptions.map((p, i) => (
              <div key={p.id} id={`${listboxId}-${i}`} role="option" aria-selected={i === mentionIndex}
                className={i === mentionIndex ? 'chat-mention-option is-active' : 'chat-mention-option'}
                onMouseEnter={() => setMentionIndex(i)} onMouseDown={(e) => { e.preventDefault(); insertMention(p); }}>
                <Avatar member={p} size={24} />
                <strong>{p.name}</strong>
                {p.department && <span>{p.department}</span>}
              </div>
            ))}
          </div>
        )}
        {pollDraft && (
          <div className="chat-poll-draft">
            <input className="form-input" autoFocus maxLength={200} aria-label="Poll question" placeholder="Ask a question — e.g. Which day works for the meeting?"
              value={pollDraft.question} onChange={(e) => setPollDraft((d) => ({ ...d, question: e.target.value }))} />
            {pollDraft.options.map((o, i) => (
              <div key={i} className="chat-poll-option">
                <input className="form-input" maxLength={80} aria-label={`Option ${i + 1}`} placeholder={`Option ${i + 1}`} value={o}
                  onChange={(e) => setPollDraft((d) => ({ ...d, options: d.options.map((x, j) => (j === i ? e.target.value : x)) }))} />
                {pollDraft.options.length > 2 && (
                  <button type="button" className="chat-tool" aria-label={`Remove option ${i + 1}`} onClick={() => setPollDraft((d) => ({ ...d, options: d.options.filter((_, j) => j !== i) }))}>
                    <LuX size={14} />
                  </button>
                )}
              </div>
            ))}
            <div className="chat-poll-actions">
              {pollDraft.options.length < 6 && (
                <button type="button" className="ui-link" onClick={() => setPollDraft((d) => ({ ...d, options: [...d.options, ''] }))}>+ Add option</button>
              )}
              <span style={{ flex: 1 }} />
              <button type="button" className="btn-secondary" onClick={() => setPollDraft(null)}>Cancel</button>
              <button type="button" className="btn-primary" disabled={!pollReady || sendingPoll} onClick={sendPoll}>
                {sendingPoll ? 'Sending…' : 'Send poll'}
              </button>
            </div>
          </div>
        )}
        {photo && (
          <div className="chat-photo-preview">
            <img src={photo} alt="Photo to send" />
            <button type="button" onClick={() => { setPhoto(''); photoFile.current = null; }} aria-label="Remove photo"><LuX size={12} /></button>
          </div>
        )}
        <div className="chat-compose-row">
          <div className="chat-tools">
            <button type="button" className={pollDraft ? 'chat-tool is-on' : 'chat-tool'} title="Create a poll" aria-label="Create a poll" aria-pressed={!!pollDraft} onClick={togglePoll}>
              <LuChartBar size={18} />
            </button>
            <button type="button" className="chat-tool" title="Add a photo" aria-label="Add a photo" onClick={pickPhoto}>
              <LuImage size={18} />
            </button>
          </div>
          <div className="chat-tools-more">
            <button type="button" className={attachOpen ? 'chat-tool is-on' : 'chat-tool'} aria-label="Add a poll or a photo" aria-expanded={attachOpen} onClick={() => setAttachOpen((o) => !o)}>
              <LuPlus size={20} />
            </button>
            {attachOpen && (
              <div className="chat-attach-menu" role="menu">
                <button type="button" role="menuitem" onClick={togglePoll}><LuChartBar size={18} /> Poll</button>
                <button type="button" role="menuitem" onClick={pickPhoto}><LuImage size={18} /> Photo</button>
              </div>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" onChange={handlePhoto} hidden />
          <textarea
            ref={inputRef}
            value={text}
            maxLength={MAX_TEXT}
            rows={1}
            aria-label="Message"
            placeholder="Write a message…"
            aria-autocomplete="list"
            aria-controls={mentionOptions.length ? listboxId : undefined}
            aria-activedescendant={activeOption}
            onChange={(e) => { setText(e.target.value); updateMentionQuery(e.target.value, e.target.selectionStart); }}
            onKeyDown={onKeyDown}
            onFocus={() => setAttachOpen(false)}
            onBlur={() => setTimeout(() => setMentionQuery(null), 150)}
            className="form-input chat-input"
          />
          <button type="button" className="btn-primary chat-send" onClick={send} disabled={sending || (!text.trim() && !photo)} aria-label="Send">
            <LuSend size={16} />
          </button>
        </div>
      </div>

      {lightbox && <Lightbox src={lightbox} onClose={closeLightbox} />}
      {sheetFor && (
        <MessageSheet message={sheetFor} canDelete={canDeleteMsg(sheetFor)} onCopy={() => copy(sheetFor)} onDelete={() => remove(sheetFor)}
          onMakeTask={canTask(sheetFor) ? () => makeTask(sheetFor) : undefined} onClose={closeSheet} />
      )}
    </div>
  );
}
