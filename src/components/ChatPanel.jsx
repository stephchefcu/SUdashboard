import { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';
import { LuSend, LuImage, LuTrash2, LuX, LuMessageCircle, LuChartBar, LuPlus, LuArrowDown, LuCopy, LuListPlus, LuSquareCheck, LuSmilePlus, LuReply, LuPin, LuPinOff, LuSearch } from 'react-icons/lu';
import PollCard from './PollCard';
import { Avatar } from './ui';
import { useSession, usePeople, useActions, useChatState } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { compressImage } from '../utils/helpers';
import { storageReady, uploadChatPhoto, chatPhotoUrl, deleteChatPhoto } from '../firebase/chatPhotos';
import {
  isChatMember, chatPeople, findMentions, messageParts, dayLabel, sameDay, clockTime, fullTime, chatKey,
  REACTIONS, reactionSummary, toggleReaction, replySnippet, replyRef, searchMessages,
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
//
// On a message (hover icons, or a long press on phones): react (REACTIONS, your
// own entry only), reply (the new message quotes it: replyTo), pin (the item's
// people or an admin; pinned ones sit in a bar at the top), make a task, delete.
// Search looks through the newest SEARCH_LOAD messages. A photo can also be
// pasted or dropped in. "New messages" marks where you left off.

const GROUP_MS = 5 * 60 * 1000;
// Messages loaded to search, or to find an older one a reply / pin points at.
const SEARCH_LOAD = 500;
const LONG_PRESS_MS = 450;
// Two taps on a message within this long (and close together) open its menu too.
const DOUBLE_TAP_MS = 350;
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
function MessageSheet({ message, canDelete, onCopy, onDelete, onMakeTask, onReply, onPin, pinned, myReactions = [], onReact, onClose }) {
  const firstRef = useRef(null);
  // The click that ends the tap (or press) which opened the menu lands on the
  // backdrop just drawn over the message: it mustn't close the menu again.
  const openedAt = useRef(Date.now());
  useEffect(() => {
    firstRef.current?.focus();
    // Caught first and stopped: Esc closes the menu, not the dialog behind it.
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return createPortal(
    <div className="chat-sheet-backdrop" onClick={() => { if (Date.now() - openedAt.current > 400) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Message" className="chat-sheet" onClick={(e) => e.stopPropagation()}>
        {onReact && (
          <div className="chat-sheet-reactions" role="group" aria-label="React">
            {REACTIONS.map((e) => (
              <button key={e} type="button" aria-pressed={myReactions.includes(e)} aria-label={`React ${e}`} onClick={() => onReact(e)}>{e}</button>
            ))}
          </div>
        )}
        {onReply && <button type="button" className="chat-sheet-item" onClick={onReply}><LuReply size={18} /> Reply</button>}
        {message.text && <button ref={firstRef} type="button" className="chat-sheet-item" onClick={onCopy}><LuCopy size={18} /> Copy text</button>}
        {onPin && <button type="button" className="chat-sheet-item" onClick={onPin}>{pinned ? <><LuPinOff size={18} /> Unpin</> : <><LuPin size={18} /> Pin to the top</>}</button>}
        {onMakeTask && <button type="button" className="chat-sheet-item" onClick={onMakeTask}><LuListPlus size={18} /> Make a task</button>}
        {canDelete && <button ref={message.text ? undefined : firstRef} type="button" className="chat-sheet-item is-danger" onClick={onDelete}><LuTrash2 size={18} /> Delete message</button>}
        <button type="button" className="chat-sheet-item is-cancel" onClick={onClose}>Cancel</button>
      </div>
    </div>,
    document.body,
  );
}

export default function ChatPanel({ kind, item, height = 420, fill = false, notMemberHint, notMemberAction, tasks, onMakeTask, onOpenTasks, focusMessage, onFocused }) {
  const { currentUser } = useSession();
  const { members = [] } = usePeople();
  const { subscribeChat, sendChatMessage, deleteChatMessage, markChatSeen, setMyReactions, setMessagePinned, subscribePinned } = useActions();
  const { chatMeta = {}, chatSeen = {} } = useChatState();
  const { notify, confirm } = useNotify();
  const id = item?.id;
  const canChat = isChatMember(kind, item, currentUser);
  // Pinning: the item's people or an admin, not an event's goers (rules: isPinChange).
  const canPin = canChat && (currentUser?.isAdmin === true || isChatMember(kind, { ...item, going: [] }, { ...currentUser, isAdmin: false }));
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
  const [replyTo, setReplyTo] = useState(null);
  const [reactFor, setReactFor] = useState('');   // message id whose emoji picker is open
  const [reactBelow, setReactBelow] = useState(false); // near the top of the list it opens downwards
  const [pinned, setPinned] = useState([]);
  const [pinIndex, setPinIndex] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [flashId, setFlashId] = useState('');
  const [dragging, setDragging] = useState(false);
  // When the reader last looked, captured as the chat opens: "New messages" goes above what came after.
  const [since, setSince] = useState(null);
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
  useEffect(() => { setAttempt(0); setCount(CHAT_PAGE); setSince(null); setReplyTo(null); setSearchOpen(false); setSearchQuery(''); }, [kind, id, canChat]);
  // Pinned messages: their own small query, so an old pin shows without loading the chat back to it.
  useEffect(() => {
    if (!canChat || !id) { setPinned([]); return undefined; }
    return subscribePinned(kind, id, (list) => { setPinned(list || []); setPinIndex(0); });
  }, [kind, id, canChat, subscribePinned]);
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

  // Seen = the newest message has been on screen. Re-marked as messages arrive
  // and when the server's count catches up (so "3 new" counts only others' news).
  const lastId = messages?.length ? messages[messages.length - 1].id : '';
  const key = chatKey(kind, id);
  const metaCount = chatMeta[key]?.count;
  const seenBefore = chatSeen[key];
  useEffect(() => {
    if (!canChat || !id || messages == null) return;
    if (since == null) setSince(Number(seenBefore) || 0);
    if (document.visibilityState === 'visible') markChatSeen(kind, id);
  }, [kind, id, canChat, lastId, messages, markChatSeen, metaCount]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const takePhotoFile = async (file) => {
    if (!file) return;
    if (!String(file.type || '').startsWith('image/')) { notify('Only photos can be added here.', 'error'); return; }
    try {
      setPhoto(await compressImage(file, ...(storageReady() ? STORED_PHOTO : INLINE_PHOTO)));
      photoFile.current = file;
    } catch (err) {
      notify(err?.message || 'Could not use this photo.', 'error');
    }
  };
  const handlePhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    takePhotoFile(file);
  };
  // A screenshot or copied image pasted into the message box becomes the photo
  // (text pastes as usual; a copy that carries both keeps the text).
  const onPaste = (e) => {
    const data = e.clipboardData;
    const file = [...(data?.files || [])].find((f) => String(f.type).startsWith('image/'));
    if (!file || (data.getData('text/plain') || '').trim()) return;
    e.preventDefault();
    takePhotoFile(file);
  };
  const dropHandlers = {
    onDragOver: (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); if (!dragging) setDragging(true); } },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); },
    onDrop: (e) => {
      const file = [...(e.dataTransfer?.files || [])].find((f) => String(f.type).startsWith('image/'));
      setDragging(false);
      if (!file) return;
      e.preventDefault();
      takePhotoFile(file);
    },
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
      await sendChatMessage(kind, id, {
        text: body, photo: inline, photoPath, mentions: findMentions(body, people.filter((p) => !myIds.includes(String(p.id)))),
        replyTo: replyTo ? replyRef(replyTo) : null,
      });
      setText('');
      setPhoto('');
      setReplyTo(null);
      photoFile.current = null;
      setMentionQuery(null);
    } catch (err) {
      if (photoPath) deleteChatPhoto(photoPath); // the message wasn't posted — don't leave its photo behind
      console.error('send chat message failed:', err);
      notify(err?.code === 'permission-denied' ? "You can't post in this chat." : 'Message not sent. Check your connection and try again.', 'error');
    } finally {
      setSending(false);
    }
  }, [text, photo, sending, sendChatMessage, kind, id, currentUser?.id, people, myIds, notify, replyTo]);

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
    if (e.key === 'Escape') { if (mentionQuery == null && replyTo) setReplyTo(null); setMentionQuery(null); return; }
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
  const react = async (m, emoji) => {
    setSheetFor(null);
    setReactFor('');
    const mine = (m.reactions || {})[String(currentUser?.id)] || [];
    try {
      await setMyReactions(kind, id, m.id, toggleReaction(mine, emoji));
    } catch {
      notify('Could not add the reaction.', 'error');
    }
  };
  const startReply = (m) => {
    setSheetFor(null);
    setReplyTo(m);
    setPollDraft(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  // The emoji picker closes on a click anywhere else.
  useEffect(() => {
    if (!reactFor) return undefined;
    const close = (e) => { if (!e.target.closest?.('.chat-actions.is-open')) setReactFor(''); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [reactFor]);
  const togglePin = async (m) => {
    setSheetFor(null);
    try {
      await setMessagePinned(kind, id, m.id, !m.pinnedAt);
      notify(m.pinnedAt ? 'Unpinned.' : 'Pinned to the top of the chat.', 'success');
    } catch {
      notify(m.pinnedAt ? 'Could not unpin the message.' : 'Could not pin the message.', 'error');
    }
  };

  // Scroll to a message (a reply's quote, a pin, a search result), loading
  // older messages first if it isn't on screen yet.
  const pendingJump = useRef('');
  const showMessage = (msgId) => {
    const el = listRef.current?.querySelector(`[data-msg-id="${CSS.escape(String(msgId))}"]`);
    if (!el) return false;
    nearBottom.current = false;
    userScrolledAt.current = Date.now();
    setAtBottom(false);
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setFlashId(String(msgId));
    setTimeout(() => setFlashId((f) => (f === String(msgId) ? '' : f)), 1800);
    return true;
  };
  const jumpTo = (msgId) => {
    if (!msgId || showMessage(msgId)) return;
    if (!hasEarlier) { notify('That message is no longer in the chat.', 'info'); return; }
    pendingJump.current = String(msgId);
    setCount((c) => Math.max(c, SEARCH_LOAD));
  };
  useLayoutEffect(() => {
    const want = pendingJump.current;
    if (!want || messages == null) return;
    if (messages.some((m) => String(m.id) === want)) {
      pendingJump.current = '';
      requestAnimationFrame(() => showMessage(want));
    } else if (messages.length < count) {
      pendingJump.current = '';
      notify('That message is no longer in the chat.', 'info');
    } else if (count < SEARCH_LOAD * 2) {
      setCount((c) => c + SEARCH_LOAD);
    } else {
      pendingJump.current = '';
      notify('That message is too far back to show here.', 'info');
    }
  }, [messages]); // eslint-disable-line react-hooks/exhaustive-deps

  // focusMessage (a task's "From the chat"): open the chat at that message, once.
  const focused = useRef('');
  useEffect(() => {
    if (!focusMessage || messages == null || focused.current === focusMessage) return;
    focused.current = focusMessage;
    requestAnimationFrame(() => jumpTo(focusMessage));
    onFocused?.();
  }, [focusMessage, messages]); // eslint-disable-line react-hooks/exhaustive-deps

  // Search: the newest SEARCH_LOAD messages are loaded once it opens.
  const openSearch = () => {
    setSearchOpen(true);
    setCount((c) => Math.max(c, SEARCH_LOAD));
  };
  const closeSearch = () => { setSearchOpen(false); setSearchQuery(''); };
  const results = useMemo(() => (searchOpen ? searchMessages(messages || [], searchQuery, nameOf) : []),
    [searchOpen, messages, searchQuery]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const hasMenu = (m) => !m.pending;
  // Phones: a long press or a double tap opens the message's menu. A tap on a
  // link, photo, quote or poll inside the message does its own thing instead.
  const lastTap = useRef(null);
  const openMenu = (m) => { pressed.current = true; navigator.vibrate?.(10); setSheetFor(m); };
  const pressHandlers = (m) => (hasMenu(m) ? {
    onPointerDown: (e) => {
      if (e.pointerType !== 'touch') return;
      pressed.current = false;
      const start = { x: e.clientX, y: e.clientY };
      clearTimeout(press.current?.timer);
      press.current = { start, timer: setTimeout(() => openMenu(m), LONG_PRESS_MS) };
    },
    onPointerMove: (e) => {
      const p = press.current;
      if (p && Math.hypot(e.clientX - p.start.x, e.clientY - p.start.y) > 10) { clearTimeout(p.timer); press.current = null; }
    },
    onPointerUp: (e) => {
      const p = press.current;
      clearTimeout(p?.timer);
      press.current = null;
      if (e.pointerType !== 'touch' || !p || pressed.current || e.target.closest?.('a, button, input, label')) return;
      const tap = { id: String(m.id), at: Date.now(), x: e.clientX, y: e.clientY };
      const prev = lastTap.current;
      if (prev && prev.id === tap.id && tap.at - prev.at < DOUBLE_TAP_MS && Math.hypot(tap.x - prev.x, tap.y - prev.y) < 30) {
        lastTap.current = null;
        openMenu(m);
      } else {
        lastTap.current = tap;
      }
    },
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
  // "New messages" goes above the first message from someone else since you last looked.
  const firstNew = since > 0 && messages?.length ? messages.findIndex((m) => m.createdAt > since && !myIds.includes(String(m.author))) : -1;
  const pin = pinned.length ? pinned[Math.min(pinIndex, pinned.length - 1)] : null;
  const searching = searchOpen && searchQuery.trim() !== '';

  return (
    <div ref={rootRef} className={['chat-panel', fill && 'is-fill', dragging && 'is-dropping'].filter(Boolean).join(' ')}
      style={fill ? undefined : { '--chat-list-h': `${height}px` }} {...dropHandlers}>
      {dragging && <div className="chat-drop" aria-hidden="true"><LuImage size={22} /> Drop the photo to add it</div>}
      <div className="chat-head">
        {people.length > 0 && (
          <span className="chat-head-people" title={people.map((p) => p.name).filter(Boolean).join(', ')}>
            {shown.map((p) => <span key={p.id} className="ui-avatar-stack"><Avatar member={p} size={24} /></span>)}
            {people.length > shown.length && <span className="chat-head-more">+{people.length - shown.length}</span>}
          </span>
        )}
        <span className="chat-head-count">{people.length === 1 ? '1 person' : `${people.length} people`}</span>
        <span className="chat-head-hint">Type <strong>@</strong> to mention someone</span>
        <button type="button" className={searchOpen ? 'chat-tool is-on' : 'chat-tool'} aria-label="Search messages" title="Search messages"
          aria-pressed={searchOpen} onClick={searchOpen ? closeSearch : openSearch}>
          <LuSearch size={16} />
        </button>
      </div>
      {searchOpen && (
        <div className="chat-search">
          <LuSearch size={15} aria-hidden="true" />
          <input className="form-input" autoFocus type="search" aria-label="Search this chat" placeholder="Search this chat…" value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); closeSearch(); } }} />
          <button type="button" className="chat-tool" aria-label="Close search" onClick={closeSearch}><LuX size={15} /></button>
        </div>
      )}
      {pin && !searchOpen && (
        <div className="chat-pinned">
          <button type="button" className="chat-pinned-main" onClick={() => { jumpTo(pin.id); setPinIndex((i) => (i + 1) % pinned.length); }}
            title="Show the pinned message">
            <LuPin size={14} aria-hidden="true" />
            <span className="chat-pinned-label">Pinned{pinned.length > 1 ? ` ${Math.min(pinIndex, pinned.length - 1) + 1}/${pinned.length}` : ''}</span>
            <span className="chat-pinned-text">{nameOf(pin) ? `${nameOf(pin)}: ` : ''}{replySnippet(pin)}</span>
          </button>
          {canPin && (
            <button type="button" className="chat-tool" aria-label="Unpin" title="Unpin" onClick={() => togglePin(pin)}><LuPinOff size={14} /></button>
          )}
        </div>
      )}

      <div className="chat-body">
        <div ref={listRef} onScroll={onScroll} onWheel={userScrolling} onTouchMove={userScrolling} onPointerDown={userScrolling} onKeyDown={userScrolling}
          className="chat-list" role="log" aria-label="Messages" hidden={searching}>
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
              const chips = reactionSummary(m.reactions, myIds);
              const myReactions = (m.reactions || {})[String(currentUser?.id)] || [];
              const replyAuthor = m.replyTo ? (memberOf(m.replyTo.author)?.name || '') : '';
              return (
                <div key={m.id} className={flashId === String(m.id) ? 'chat-item is-flash' : 'chat-item'} data-msg-id={m.id}>
                  {newDay && <div className="chat-day"><span>{dayLabel(m.createdAt)}</span></div>}
                  {i === firstNew && <div className="chat-new-divider" role="separator"><span>New messages</span></div>}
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
                        {m.replyTo && (
                          <button type="button" className="chat-quote" onClick={() => jumpTo(m.replyTo.id)} title="Show the message this replies to">
                            <strong>{replyAuthor || 'Message'}</strong>
                            <span>{m.replyTo.text}</span>
                          </button>
                        )}
                        {m.pinnedAt && <span className="chat-pin-mark" title="Pinned"><LuPin size={11} aria-label="Pinned" /></span>}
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
                      {chips.length > 0 && (
                        <div className="chat-reactions">
                          {chips.map((c) => {
                            const names = c.who.map((w) => memberOf(w)?.name).filter(Boolean).join(', ');
                            return (
                              <button key={c.emoji} type="button" className={c.mine ? 'chat-reaction is-mine' : 'chat-reaction'} aria-pressed={c.mine}
                                aria-label={`${c.emoji} ${c.count}${names ? `: ${names}` : ''}`} title={names} onClick={() => react(m, c.emoji)}>
                                <span aria-hidden="true">{c.emoji}</span> {c.count}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {taskFor.get(String(m.id)) && (() => {
                        const t = taskFor.get(String(m.id));
                        const who = t.assignedTo ? (memberOf(t.assignedTo)?.name || '') : '';
                        const isDone = String(t.status || '').toLowerCase() === 'done';
                        return (
                          <button type="button" className={isDone ? 'chat-task-chip is-done' : 'chat-task-chip'} onClick={() => onOpenTasks?.(t.id)}
                            title={`Task: ${t.title}`}>
                            <LuSquareCheck size={13} aria-hidden="true" />
                            {isDone ? 'Task done' : 'Task'}{who ? ` · ${who}` : ''}
                          </button>
                        );
                      })()}
                    </div>
                    {!m.pending && (
                      <div className={reactFor === String(m.id) ? 'chat-actions is-open' : 'chat-actions'}>
                        <button type="button" className="chat-act" onClick={(e) => {
                          const list = listRef.current?.getBoundingClientRect();
                          setReactBelow(!!list && e.currentTarget.getBoundingClientRect().top - list.top < 56);
                          setReactFor((r) => (r === String(m.id) ? '' : String(m.id)));
                        }}
                          title="React" aria-label="React" aria-expanded={reactFor === String(m.id)}>
                          <LuSmilePlus size={15} />
                        </button>
                        {reactFor === String(m.id) && (
                          <div className={reactBelow ? 'chat-react-picker is-below' : 'chat-react-picker'} role="group" aria-label="React"
                            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setReactFor(''); } }}>
                            {REACTIONS.map((e) => (
                              <button key={e} type="button" autoFocus={e === REACTIONS[0]} aria-pressed={myReactions.includes(e)} aria-label={`React ${e}`}
                                onClick={() => react(m, e)}>{e}</button>
                            ))}
                          </div>
                        )}
                        <button type="button" className="chat-act" onClick={() => startReply(m)} title="Reply" aria-label="Reply">
                          <LuReply size={15} />
                        </button>
                        {canPin && (
                          <button type="button" className="chat-act" onClick={() => togglePin(m)} title={m.pinnedAt ? 'Unpin' : 'Pin to the top'}
                            aria-label={m.pinnedAt ? 'Unpin' : 'Pin to the top'}>
                            {m.pinnedAt ? <LuPinOff size={15} /> : <LuPin size={15} />}
                          </button>
                        )}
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
                    )}
                  </div>
                </div>
              );
            })}
          </>)}
        </div>
        {searching && (
          <div className="chat-results" role="region" aria-label="Search results">
            <p className="chat-results-note" role="status">
              {results.length === 0 ? 'Nothing found.' : `${results.length} message${results.length === 1 ? '' : 's'} found.`}
              {hasEarlier && ` Searched the newest ${messages?.length || 0}.`}
            </p>
            {results.slice(0, 100).map((m) => (
              <button key={m.id} type="button" className="chat-result" onClick={() => { closeSearch(); requestAnimationFrame(() => jumpTo(m.id)); }}>
                <span className="chat-result-meta"><strong>{nameOf(m) || 'Member'}</strong> · {fullTime(m.createdAt)}</span>
                <span className="chat-result-text">{replySnippet(m)}</span>
              </button>
            ))}
          </div>
        )}
        {!searching && !atBottom && messages?.length > 0 && (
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
        {replyTo && (
          <div className="chat-reply-draft">
            <LuReply size={15} aria-hidden="true" />
            <div>
              <strong>Replying to {nameOf(replyTo) || 'a message'}</strong>
              <span>{replySnippet(replyTo)}</span>
            </div>
            <button type="button" className="chat-tool" aria-label="Cancel reply" onClick={() => setReplyTo(null)}><LuX size={14} /></button>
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
            onPaste={onPaste}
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
          onMakeTask={canTask(sheetFor) ? () => makeTask(sheetFor) : undefined}
          onReply={() => startReply(sheetFor)} onReact={(e) => react(sheetFor, e)}
          myReactions={(sheetFor.reactions || {})[String(currentUser?.id)] || []}
          onPin={canPin ? () => togglePin(sheetFor) : undefined} pinned={!!sheetFor.pinnedAt}
          onClose={closeSheet} />
      )}
    </div>
  );
}
