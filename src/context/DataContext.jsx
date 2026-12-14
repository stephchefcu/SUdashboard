import { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { db } from '../firebase/config';
import { registerAccount, loginAccount, loginWithGoogle as loginWithGoogleFn, logoutAccount, subscribeToAuthState, approveMemberAccount, rejectApplicationAccount, sendPasswordReset, changeAccountPassword, changeMemberEmailAccount, archiveMemberAccount, restoreMemberAccount, deleteMemberAccount, promoteMemberToAdmin, fetchAdminRoster, removeAdminRights, checkPasswordPolicy as checkPasswordPolicyFn, getMinPasswordLength as getMinPasswordLengthFn } from '../firebase/auth';
import { notifyTelegram, connectTelegram as connectTelegramFn, adminTelegramLink as adminTelegramLinkFn, fetchMemberActivity, sendTelegramNudge, announceChatMessage, announceKudos, announceAction, announceRsvp, announceRequest, announceNotice, announceSuggestionAnswer, decideRequestFn } from '../firebase/telegram';
import { announceMemberChange, touchesDirectory } from '../firebase/directory';
import { pushCalendar, setCalendarPush } from '../firebase/calendar';
import { useNotify } from './NotificationContext';
import {
  collection,
  collectionGroup,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  FieldPath,
  arrayUnion,
  arrayRemove,
  onSnapshot,
  writeBatch,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  increment,
  serverTimestamp,
  addDoc,
  limitToLast,
  documentId,
} from 'firebase/firestore';
import { generateId, isArchivedMember } from '../utils/helpers';
import { buildTelegramNotice, buildJoinNotice, buildNudgeText, describeChanges } from '../utils/telegramMessage';
import { findOwnMember, externalCalendarsOn } from '../utils/permissions';
import { computeSavePatch, isEmptyPatch, applyPatch, withoutUndefined, toUpdateArgs } from '../utils/savePatch';
import { toUsageWrite } from '../utils/usage';
import { chatKey, isChatMember, isUnread, unreadCount, myChatKeys, CHAT_PAGE } from '../utils/chat';
import { kudosId as makeKudosId } from '../utils/kudos';
import { progressFromTasks, withDoneAt } from '../utils/projectProgress';
import { WINDOWED, liveQueries, historyCollections, windowStart, mergeSources } from '../utils/liveWindow';
import { deleteChatPhoto } from '../firebase/chatPhotos';

/*
 * The app's data hub: Firestore subscriptions, auth, and every write.
 *
 * One provider, five contexts, so a change re-renders only the components that
 * read it (a chat message somewhere used to re-render every page component):
 *   useSession()    who is signed in, loading / ready flags
 *   usePeople()     members, directory, departments, settings, event types,
 *                   applications, suggestions, templates
 *   useWork()       projects, events, meetings, notices, kudos, requests, history
 *   useChatState()  unread chat markers
 *   useActions()    every save / delete / subscribe function (stable identity)
 * useData() still returns all of it, for code that wants everything.
 *
 * Projects, events and meetings are kept live only for recent
 * and open items (utils/liveWindow.js); useHistory() loads the rest when a
 * screen needs it.
 */

const SessionContext = createContext(null);
const PeopleContext = createContext(null);
const WorkContext = createContext(null);
const ChatStateContext = createContext(null);
const ActionsContext = createContext(null);

// Logging out removes the app's localStorage keys (su-*): remembered views,
// and any member data a long-gone offline mode cached before 2026-12. The purge
// sentinel stays so the old one-time migration never re-runs anywhere.
const clearLocalData = () => {
  try {
    const toRemove = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('su-') && k !== 'su-storage-purged-v8') toRemove.push(k);
    }
    toRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch (err) {
    console.warn('Error clearing local data:', err);
  }
};

// The same value (by content) keeps the same identity, so a members snapshot
// that didn't touch your own doc doesn't hand every consumer a "new" currentUser.
function useStableValue(value) {
  const ref = useRef(value);
  const json = JSON.stringify(value ?? null);
  const last = useRef(json);
  if (json !== last.current) { last.current = json; ref.current = value; }
  return ref.current;
}

const toList = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));
// Per-collection clean-up of what comes back from Firestore.
const MAPPERS = {
  members: (snap) => snap.docs.map((d) => {
    const { year: _y, level: _l, bio: _b, ...cleanM } = d.data();
    return { ...cleanM, id: d.id };
  }),
  projects: (snap) => snap.docs.map((d) => {
    const data = d.data();
    return { ...data, status: data.status === 'review' ? 'in-progress' : data.status, id: d.id };
  }),
};
const mapperFor = (col) => MAPPERS[col] || toList;

export function DataProvider({ children }) {
  // Surface write failures (permission-denied, validation, quota) instead of
  // swallowing them: without this, a rejected setDoc left the optimistic local
  // update on screen as a fake "success" that silently reverted on next sync.
  const { notify } = useNotify();

  const [members, setMembers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [events, setEvents] = useState([]);
  const [notices, setNotices] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [eventTypes, setEventTypes] = useState([]);
  const [applications, setApplications] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [directory, setDirectory] = useState([]);
  const [settings, setSettings] = useState({});
  const [error, setError] = useState(null);

  // True once every approved-only subscription has delivered its first snapshot,
  // i.e. the workspace actually has its data rather than rendering empty lists.
  const [dataReady, setDataReady] = useState(false);

  const [authState, setAuthState] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    const unsub = subscribeToAuthState((state) => {
      setAuthState(state);
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  // Strict priority (id, then uid field, then email for unbound legacy docs
  // only) — see findOwnMember for why an any-field match is unsafe here.
  const ownMember = useStableValue(useMemo(
    () => (authState ? findOwnMember(members, authState.uid, authState.email) : null),
    [members, authState],
  ));

  const currentUser = useMemo(() => {
    // Only approved accounts count as "logged in" for the app (the custom claim).
    if (!authState || !authState.approved) return null;
    // Admin UI state comes ONLY from the trusted auth claim (authState.isAdmin —
    // the `admin` custom claim). It is deliberately NOT derived from the member
    // document's role/isAdmin fields, which are editable and would otherwise let
    // a doc edit confer admin UI. (The rules already enforce the claim, so any
    // doc-derived "admin" was UI-only and misleading anyway.)
    return {
      id: authState.uid,
      uid: authState.uid,
      email: authState.email,
      ...ownMember,
      isAdmin: authState.isAdmin === true,
    };
  }, [authState, ownMember]);
  // Handlers read the signed-in member from here, so they keep one identity
  // for the whole session (and useActions() consumers never re-render).
  const userRef = useRef(currentUser);
  userRef.current = currentUser;

  const login = useCallback(async (email, password, pendingGoogle = null) => {
    const res = await loginAccount(email, password, pendingGoogle);
    return res.user;
  }, []);
  const loginWithGoogle = useCallback(async () => (await loginWithGoogleFn()).user, []);

  const approveMember = useCallback((uid, memberData) => approveMemberAccount(uid, memberData), []);
  const rejectApplication = useCallback((uid, reason) => rejectApplicationAccount(uid, reason), []);
  const resetPassword = useCallback((email) => sendPasswordReset(email), []);
  const changePassword = useCallback((currentPassword, newPassword) => changeAccountPassword(currentPassword, newPassword), []);
  // Password rules are read from the live server policy, never hardcoded here.
  const checkPasswordPolicy = useCallback((password) => checkPasswordPolicyFn(password), []);
  const getMinPasswordLength = useCallback(() => getMinPasswordLengthFn(), []);
  const changeMemberEmail = useCallback((uid, email) => changeMemberEmailAccount(uid, email), []);
  const connectTelegram = useCallback(() => connectTelegramFn(), []);
  // Admin-only: a link an admin can hand to a member who never signs in.
  const adminTelegramLink = useCallback((targetUid) => adminTelegramLinkFn(targetUid), []);
  // Admin-only: Analytics → Member activity (see the memberActivity function).
  const getMemberActivity = useCallback(() => fetchMemberActivity(), []);
  // Admin-only: send one member the "we miss you" Telegram nudge; resolves to messages sent.
  const nudgeMember = useCallback((uid, name) => sendTelegramNudge(uid, buildNudgeText(name)), []);

  const register = useCallback(async (emailOrData, passwordArg, nameArg, additionalData = {}) => {
    let email, password, name, data;
    if (typeof emailOrData === 'object' && emailOrData !== null) {
      email = emailOrData.email;
      password = emailOrData.password;
      name = emailOrData.name;
      data = emailOrData;
    } else {
      email = emailOrData;
      password = passwordArg;
      name = nameArg;
      data = additionalData;
    }

    const emailPrefix = email ? email.split('@')[0].trim().toLowerCase() : '';
    const cleanName = (name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const generatedUsername = (data.username && data.username.trim()) || emailPrefix || cleanName || 'member';

    return registerAccount({
      ...data,
      email: email.trim(),
      password,
      name: (name || emailPrefix || 'Member').trim(),
      username: generatedUsername,
      role: data.role || 'Member',
      reportsTo: data.reportsTo || null,
      department: data.department || '',
      // Optional: left empty when not chosen, never a made-up default.
      branch: data.branch || '',
      city: data.city || '',
      phone: data.phone || '',
      birthDate: data.birthDate || '',
      telegram: data.telegram || '',
      currentSchool: data.currentSchool || '',
      dreamUniversity: data.dreamUniversity || '',
      major: data.major || '',
      faculty: data.faculty || 'General',
      interests: Array.isArray(data.interests) ? data.interests : (data.interests ? data.interests.split(',').map(s => s.trim()).filter(Boolean) : []),
      skills: Array.isArray(data.skills) ? data.skills : (data.skills ? data.skills.split(',').map(s => s.trim()).filter(Boolean) : []),
      socialLinks: {
        linkedin: data.socialLinks?.linkedin || data.linkedin || '',
        instagram: data.socialLinks?.instagram || data.instagram || ''
      },
      avatar: data.avatar || '',
      joinDate: new Date().toISOString().split('T')[0]
    });
  }, []);

  const logout = useCallback(async () => {
    await logoutAccount();
    setAuthState(null);
    clearLocalData();
  }, []);

  // Public, non-sensitive collections: the directory (mirrored from members by
  // the functions — used by the logged-out registration page), departments and
  // settings. The full `members` collection is subscribed only when approved.
  useEffect(() => {
    if (!db) return undefined;
    const unsubDirectory = onSnapshot(collection(db, 'directory'), (snap) => setDirectory(toList(snap)),
      (err) => console.error('Firestore subscription error (directory):', err));
    // Reflect Firestore exactly — an empty collection stays empty (no injected
    // defaults: deliberately removed departments must not reappear).
    const unsubDepartments = onSnapshot(collection(db, 'departments'), (snap) => setDepartments(toList(snap)), (err) => {
      setError(err.message);
      console.error('Firestore subscription error (departments):', err);
    });
    // No built-in fallback: cities / branches / departments come only from
    // Settings (settings/registration). Without it, the dropdowns are empty.
    const unsubSettings = onSnapshot(collection(db, 'settings'), (snap) => {
      const next = Object.fromEntries(snap.docs.map((d) => [d.id, { ...d.data(), id: d.id }]));
      setCalendarPush(externalCalendarsOn(next)); // instant Google Calendar updates only while switched on
      setSettings(next);
    }, (err) => console.error('Firestore subscription error (settings):', err));
    return () => { unsubDirectory(); unsubDepartments(); unsubSettings(); };
  }, []);

  /* ---------------- Recent items, and history on request ----------------
     Each windowed collection (projects, events, meetings) is the
     union of its recent queries (utils/liveWindow.js), or — once a screen has
     asked for history — the whole collection. */
  const windowSetters = useMemo(() => ({ projects: setProjects, events: setEvents, meetings: setMeetings }), []);
  const sources = useRef({});
  const publish = useCallback((col) => {
    const s = sources.current[col];
    if (s) windowSetters[col](mergeSources(s.parts, s.full));
  }, [windowSetters]);

  // History is wanted from the first time a screen asks until sign-out.
  const [historyWanted, setHistoryWanted] = useState(false);
  const [historyReady, setHistoryReady] = useState(false);
  const requestHistory = useCallback(() => setHistoryWanted(true), []);

  // Member PII plus the internal collections (projects, meetings, events,
  // notices, event types) are readable only by approved accounts, so
  // subscribe to them only once the user is approved. This also avoids
  // permission-denied noise for logged-out visitors.
  useEffect(() => {
    if (!db) return undefined;
    if (!authState?.approved) {
      // Signing out (or losing approval) tears these subscriptions down, so the
      // next session must wait for its own data rather than inheriting this
      // one's "ready" — or its history.
      setDataReady(false);
      setHistoryWanted(false);
      return undefined;
    }

    // Flip dataReady once every one of these has reported in. Errors count as
    // "reported": a single permission-denied collection would otherwise leave
    // the flag false forever and permanently gate anything waiting on it.
    const pending = new Set(['members', 'eventTypes']);
    const arrived = (name) => {
      if (!pending.delete(name)) return;   // only the FIRST snapshot counts
      if (pending.size === 0) setDataReady(true);
    };
    const failed = (name) => (err) => {
      setError(err.message);
      console.error(`Firestore subscription error (${name}):`, err);
      arrived(name);
    };

    const unsubs = [
      onSnapshot(collection(db, 'members'), (snap) => { setMembers(MAPPERS.members(snap)); arrived('members'); }, failed('members')),
      // Dashboard notices: the newest 30 (live, scheduled and recently ended —
      // admins remove old ones; the dashboard shows only the live ones).
      onSnapshot(query(collection(db, 'notices'), orderBy('startsAt', 'desc'), limit(30)), (snap) => setNotices(toList(snap)),
        (err) => console.warn('Firestore subscription error (notices):', err.message)),
      onSnapshot(collection(db, 'eventTypes'), (snap) => { setEventTypes(toList(snap)); arrived('eventTypes'); }, failed('eventTypes')),
    ];
    const from = windowStart();
    // Meetings are private to their people (see liveQueries): a non-admin's
    // meeting queries are the ones the rules can prove for every result.
    const who = { uid: authState.uid, email: authState.email, isAdmin: authState.isAdmin === true };
    WINDOWED.forEach((col) => {
      sources.current[col] = { parts: [], full: sources.current[col]?.full };
      liveQueries(col, from, who).forEach(([field, op, value], i) => {
        const name = `${col}#${i}`;
        pending.add(name);
        unsubs.push(onSnapshot(query(collection(db, col), where(field, op, value)), (snap) => {
          sources.current[col].parts[i] = mapperFor(col)(snap);
          publish(col);
          arrived(name);
        }, failed(name)));
      });
    });
    return () => unsubs.forEach((u) => u());
  }, [authState?.approved, authState?.uid, authState?.email, authState?.isAdmin, publish]);

  // The whole of each windowed collection, while history is wanted.
  useEffect(() => {
    if (!db || !authState?.approved || !historyWanted) return undefined;
    const src = sources.current;
    const cols = historyCollections(authState?.isAdmin === true);
    const pending = new Set(cols);
    const unsubs = cols.map((col) => onSnapshot(collection(db, col), (snap) => {
      src[col] = { ...(src[col] || { parts: [] }), full: mapperFor(col)(snap) };
      publish(col);
      if (pending.delete(col) && pending.size === 0) setHistoryReady(true);
    }, (err) => {
      console.error(`Firestore subscription error (${col} history):`, err);
      if (pending.delete(col) && pending.size === 0) setHistoryReady(true);
    }));
    return () => {
      unsubs.forEach((u) => u());
      cols.forEach((col) => { if (src[col]) { src[col].full = undefined; publish(col); } });
      setHistoryReady(false);
    };
  }, [authState?.approved, authState?.isAdmin, historyWanted, publish]);

  // Applications are admin-only reads (see firestore.rules). Subscribe only for
  // admins so regular/logged-out users don't trigger permission-denied errors.
  useEffect(() => {
    if (!db || !currentUser?.isAdmin) {
      setApplications((prev) => (prev.length ? [] : prev));
      return undefined;
    }
    return onSnapshot(collection(db, 'applications'), (snap) => setApplications(toList(snap)), (err) => {
      setError(err.message);
      console.error('Firestore subscription error (applications):', err);
    });
  }, [currentUser?.isAdmin]);

  // Suggestions: admins read the whole queue; a regular member reads (and can
  // track) only their own submissions. The client query is constrained to
  // author == uid so it satisfies the matching firestore.rules read condition.
  // currentUser is non-null only for approved accounts, so visitors stay quiet.
  const myId = currentUser?.id;
  const amAdmin = !!currentUser?.isAdmin;
  useEffect(() => {
    if (!db || !myId) {
      setSuggestions((prev) => (prev.length ? [] : prev));
      return undefined;
    }
    const ref = amAdmin ? collection(db, 'suggestions') : query(collection(db, 'suggestions'), where('author', '==', myId));
    return onSnapshot(ref, (snap) => setSuggestions(toList(snap)), (err) => {
      setError(err.message);
      console.error('Firestore subscription error (suggestions):', err);
    });
  }, [amAdmin, myId]);

  // ----- CRUD HELPERS -----
  // Handlers use functional state updates, stable setters and refs, so they
  // keep one identity for the session: useActions() consumers never re-render
  // because of data. The live collections are read from here to work out what
  // a save actually changed.
  const liveRef = useRef({});
  liveRef.current = { members, projects, events, notices, departments, eventTypes, applications, suggestions, meetings };

  // Saves write a PATCH, not the whole document (see utils/savePatch.js): only
  // the fields this save changed relative to where the edit started.
  //   opts.base   the item as the editor first saw it (an edit form's copy).
  //               Without it the base is the live item, which suits callers
  //               that spread the live object at save time ({ ...m, status }).
  //               With it, a field present in base but missing from item is
  //               deleted — the editor removed it.
  //   field: undefined   deletes that field, with or without a base.
  //   opts.silent        skip the Telegram notice (internal recalculations).
  // A save that changes nothing writes nothing and notifies no one.
  // Resolves false when the write failed (the error toast is already shown),
  // true otherwise — so a caller can say "saved" only when it was.
  const saveItem = useCallback(async (colName, item, localSetter, opts = {}) => {
    const live = (liveRef.current[colName] || []).find((i) => i && i.id === item.id);
    const isCreate = !live && !opts.base;
    const patch = isCreate
      ? { set: withoutUndefined(item), remove: [] }
      : computeSavePatch(opts.base || live, item, { deleteOmitted: !!opts.base });
    if (!isCreate && isEmptyPatch(patch)) return true;

    const optimistic = isCreate ? patch.set : applyPatch(live, patch);
    // No optimistic copy when the item vanished mid-edit (no live doc but an
    // edit base): the update will fail with not-found, and a half-built
    // placeholder would linger in the list until the next snapshot.
    if (isCreate || live) {
      localSetter((prev) => (prev.some((i) => i.id === item.id)
        ? prev.map((i) => (i.id === item.id ? optimistic : i))
        : [...prev, optimistic]));
    }

    const ref = doc(db, colName, String(item.id));
    try {
      if (isCreate) {
        await setDoc(ref, patch.set);
      } else {
        // updateDoc (not setDoc) fails on a deleted doc instead of silently
        // resurrecting it.
        await updateDoc(ref, ...toUpdateArgs(patch, { FieldPath, deleteField }));
      }
    } catch (err) {
      console.warn(`Background Firestore save warning (${colName}):`, err);
      notify(
        err?.code === 'permission-denied'
          ? "You don't have permission to make that change."
          : err?.code === 'not-found'
            ? 'That item no longer exists — it may have been deleted.'
            : 'Could not save your change. Please check your connection and try again.',
        'error',
      );
      return false;
    }
    if (colName === 'members' && touchesDirectory(live, optimistic)) announceMemberChange([item.id]);
    pushCalendar(colName, item.id, live); // Google Calendars of its people (meetings / events only)
    // Telegram DM to the people involved (fire-and-forget). Built from the full
    // resulting item so the notice can describe it, not just the changed fields.
    if (!opts.silent) {
      // 'published' = a proposal just approved (moved out of 'proposed' to a
      // live status). The Cloud Function uses created/published to decide —
      // itself — whether a new event gets its one-time all-members announcement.
      const wasProposed = (live?.status || '') === 'proposed';
      const nowLive = !['proposed', 'denied', 'cancelled'].includes((optimistic.status || '').toLowerCase());
      const action = isCreate ? 'created' : (wasProposed && nowLive ? 'published' : 'updated');
      // An edit says what changed; an edit of nothing that matters (a typo in a
      // description, notes, progress) sends nothing at all.
      const changes = action === 'updated' ? describeChanges(colName, live || {}, optimistic) : [];
      const notice = action === 'updated' && changes.length === 0 ? null : buildTelegramNotice(colName, optimistic, action);
      // Pass the item reference so the Cloud Function can verify a non-admin's
      // recipients are actual participants (anti-spam) instead of arbitrary uids.
      // The server builds each person's message from it (their language, why they got it).
      if (notice) notifyTelegram({ ...notice, context: { col: colName, id: String(item.id), action, changes } });
    }
    return true;
  }, [notify]);

  const deleteItem = useCallback(async (colName, itemOrId, localSetter) => {
    const id = typeof itemOrId === 'object' ? itemOrId.id : itemOrId;
    localSetter((prev) => prev.filter((i) => i.id !== id));
    try {
      await deleteDoc(doc(db, colName, String(id)));
    } catch (err) {
      console.warn(`Background Firestore delete warning (${colName}):`, err);
      notify(
        err?.code === 'permission-denied'
          ? "You don't have permission to delete that."
          : 'Could not delete. Please check your connection and try again.',
        'error',
      );
      return false;
    }
    if (typeof itemOrId === 'object') {
      pushCalendar(colName, id, itemOrId);
      const notice = buildTelegramNotice(colName, itemOrId, 'deleted');
      // On delete the doc is gone, so the function can't re-verify participants;
      // a non-admin's targeted recipients fall back to admins-only (still fine).
      if (notice) notifyTelegram({ ...notice, context: { col: colName, id: String(itemOrId.id), action: 'deleted', title: String(itemOrId.title || itemOrId.name || '').slice(0, 200) } });
    }
    return true;
  }, [notify]);

  const saveMember = useCallback((m, opts) => saveItem('members', m, setMembers, opts), [saveItem]);

  // Deleting a member must revoke their access, not just drop the doc: the rules
  // read a MISSING member doc as "not archived", so a doc-only delete would leave
  // their live `approved` claim working forever. The Cloud Function revokes first
  // and deletes second; firestore.rules forbid client deletes outright.
  const deleteMember = useCallback(async (m) => {
    try {
      await deleteMemberAccount(String(m.id || m.uid));
    } catch (err) {
      notify(err?.message || 'Could not delete the member.', 'error');
      return false;
    }
    // The snapshot listener will drop it too; this just avoids the round-trip.
    setMembers((prev) => prev.filter((i) => i.id !== m.id));
    return true;
  }, [notify]);

  // Archive / restore a member through admin-only Cloud Functions, so archiving
  // also revokes the member's claims + refresh tokens (real offboarding) and
  // maintains the public directory.
  const archiveMember = useCallback(async (m) => {
    try {
      await archiveMemberAccount(String(m.id || m.uid));
    } catch (err) {
      notify(err?.message || 'Could not archive the member.', 'error');
    }
  }, [notify]);

  const restoreMember = useCallback(async (m) => {
    try {
      await restoreMemberAccount(String(m.id || m.uid));
    } catch (err) {
      notify(err?.message || 'Could not restore the member.', 'error');
    }
  }, [notify]);

  // Promote a member to admin. Goes through the admin-only promoteToAdmin Cloud
  // Function because the `admin` custom CLAIM is the only thing rules and the UI
  // trust; the member doc's isAdmin is just the mirror the function updates
  // alongside it. Writing that field from here would grant nothing and mislead.
  // This is the only in-app way back to admin after restoreMember, which
  // deliberately re-grants `approved` but never `admin`.
  const promoteToAdmin = useCallback(async (m) => {
    try {
      await promoteMemberToAdmin(String(m.id || m.uid));
      notify(`${m.name || 'The member'} is now an administrator.`, 'success');
    } catch (err) {
      notify(err?.message || 'Could not promote the member.', 'error');
    }
  }, [notify]);

  // Is the signed-in admin the OWNER (the one account that may add / remove
  // admins — OWNER_UIDS on the server)? Asked once per session; only hides or
  // shows buttons — the functions decide (requireOwner).
  const [ownerInfo, setOwnerInfo] = useState({ isOwner: false, ownerConfigured: false });
  useEffect(() => {
    if (!authState?.isAdmin) { setOwnerInfo({ isOwner: false, ownerConfigured: false }); return undefined; }
    let live = true;
    fetchAdminRoster(true).then((r) => { if (live) setOwnerInfo({ isOwner: !!r?.isOwner, ownerConfigured: !!r?.ownerConfigured }); }).catch(() => {});
    return () => { live = false; };
  }, [authState?.isAdmin, authState?.uid]);

  /** Owner only: take someone's admin rights away (they stay a member). */
  const removeAdmin = useCallback(async (m) => {
    await removeAdminRights(String(m.uid || m.id));
    notify(`${m.name || 'They'} ${m.name ? 'is' : 'are'} no longer an admin.`, 'success');
  }, [notify]);

  const saveProject = useCallback((p, opts = {}) => {
    let updatedProject = p;
    if (p.status === 'done' && !p.completedAt) {
      updatedProject = { ...p, completedAt: new Date().toISOString() };
    } else if (!['done', 'archived'].includes(p.status) && p.completedAt) {
      // Re-opened (back to todo / in progress): forget when it was finished.
      // Archiving keeps the date — the term summary and history need it.
      // Explicit undefined = delete the field (saveItem writes patches, so
      // merely omitting it would leave the stale stamp on the server and the
      // project would auto-archive the moment it was marked done again).
      updatedProject = { ...p, completedAt: undefined };
    }
    return saveItem('projects', updatedProject, setProjects, opts);
  }, [saveItem]);
  const deleteProject = useCallback((p) => deleteItem('projects', p, setProjects), [deleteItem]);

  // Self-service participation: add (include) or remove the signed-in member in
  // one list field — a project's assignedMembers (Join) or an event's going
  // (RSVP). Written with arrayUnion/arrayRemove, so two people joining at once
  // can't overwrite each other, and exactly the shape firestore.rules allow a
  // non-party (isSelfJoin / isSelfRsvp). Optimistic; rolled back on failure.
  // Resolves true when the change landed.
  const setSelfIn = useCallback(async (colName, item, field, include, localSetter) => {
    const uid = userRef.current?.uid || userRef.current?.id;
    if (!uid || !item?.id) return false;
    const toggled = (list) => {
      const rest = (Array.isArray(list) ? list : []).filter((x) => x !== uid);
      return include ? [...rest, uid] : rest;
    };
    localSetter((prev) => prev.map((i) => (i.id === item.id ? { ...i, [field]: toggled(i[field]) } : i)));
    try {
      await updateDoc(doc(db, colName, String(item.id)), { [field]: include ? arrayUnion(uid) : arrayRemove(uid) });
      return true;
    } catch (err) {
      console.warn(`setSelfIn failed (${colName}.${field}):`, err);
      localSetter((prev) => prev.map((i) => (i.id === item.id ? { ...i, [field]: item[field] } : i)));
      notify(
        err?.code === 'permission-denied'
          ? "That's no longer open — it may have just been closed or changed."
          : 'Could not save. Please check your connection and try again.',
        'error',
      );
      return false;
    }
  }, [notify]);

  // Join a running project. Its people (lead + assignees) get a Telegram note.
  const joinProject = useCallback(async (p) => {
    const ok = await setSelfIn('projects', p, 'assignedMembers', true, setProjects);
    if (ok) {
      const notice = buildJoinNotice(p, userRef.current?.name || 'A member');
      notifyTelegram({ ...notice, context: { col: 'projects', id: String(p.id) } });
    }
    return ok;
  }, [setSelfIn]);
  const leaveProject = useCallback((p) => setSelfIn('projects', p, 'assignedMembers', false, setProjects), [setSelfIn]);

  // Project resources: links (Drive folders, posters, budgets…) kept on the
  // project as resources[] = { id, title, url, addedBy, addedAt }. Added and
  // removed with arrayUnion / arrayRemove so two people adding at once never
  // overwrite each other. Who may edit is the project's update rule (its people
  // + admins).
  const changeResources = useCallback(async (project, add, remove) => {
    if (!project?.id) return false;
    try {
      await updateDoc(doc(db, 'projects', String(project.id)), { resources: add ? arrayUnion(add) : arrayRemove(remove) });
      return true;
    } catch (err) {
      console.warn('resources update failed:', err);
      notify(err?.code === 'permission-denied' ? "Only the project's people can change its resources." : 'Could not save. Please try again.', 'error');
      return false;
    }
  }, [notify]);
  const addProjectResource = useCallback((project, { title, url }) => changeResources(project, {
    id: generateId('res'), title: String(title).trim().slice(0, 120), url: String(url).trim().slice(0, 2000),
    addedBy: String(userRef.current?.id || ''), addedAt: new Date().toISOString(),
  }), [changeResources]);
  const removeProjectResource = useCallback((project, resource) => changeResources(project, null, resource), [changeResources]);

  const saveEvent = useCallback((e, opts) => saveItem('events', e, setEvents, opts), [saveItem]);
  // "I'm going" toggle (event.going). No Telegram notice — an RSVP is a count,
  // not news; organizers see it on the event.
  // The SU group's post of the event shows "N going", so it's refreshed.
  const setGoing = useCallback(async (e, going) => {
    const ok = await setSelfIn('events', e, 'going', going, setEvents);
    if (ok) {
      announceRsvp(String(e.id));
      // Include yourself: after "not going" the event no longer lists you.
      const me = userRef.current?.uid || userRef.current?.id;
      pushCalendar('events', e.id, { ...e, going: [...(Array.isArray(e.going) ? e.going : []), me] });
    }
    return ok;
  }, [setSelfIn]);
  const deleteEvent = useCallback((e) => deleteItem('events', e, setEvents), [deleteItem]);

  // Dashboard notices (admins). No item notice on Telegram: a ticked notice is
  // sent by noticeSent, once, when it starts (functions/noticeBoard.js).
  const saveNotice = useCallback(async (n, opts = {}) => {
    await saveItem('notices', n, setNotices, { ...opts, silent: true });
    if (n.telegram && !n.telegramSentAt) announceNotice(n.id);
  }, [saveItem]);
  const deleteNotice = useCallback((n) => deleteItem('notices', n.id, setNotices), [deleteItem]);

  const saveDepartment = useCallback((d) => saveItem('departments', d, setDepartments), [saveItem]);
  const deleteDepartment = useCallback((d) => deleteItem('departments', d, setDepartments), [deleteItem]);

  const saveEventType = useCallback((et) => saveItem('eventTypes', et, setEventTypes), [saveItem]);
  const deleteEventType = useCallback((et) => deleteItem('eventTypes', et, setEventTypes), [deleteItem]);

  const saveApplication = useCallback((app) => saveItem('applications', app, setApplications), [saveItem]);
  const deleteApplication = useCallback((app) => deleteItem('applications', app, setApplications), [deleteItem]);

  const saveSuggestion = useCallback((sug, opts) => saveItem('suggestions', sug, setSuggestions, opts), [saveItem]);
  // Admins: status / reply / what it led to. The author hears about it privately
  // (suggestionAnswered), not through the generic item notice.
  const answerSuggestion = useCallback(async (sug, opts = {}) => {
    await saveItem('suggestions', sug, setSuggestions, { ...opts, silent: true });
    announceSuggestionAnswer(sug.id);
  }, [saveItem]);
  const deleteSuggestion = useCallback((sug) => deleteItem('suggestions', sug, setSuggestions), [deleteItem]);

  const saveMeeting = useCallback((m, opts) => saveItem('meetings', m, setMeetings, opts), [saveItem]);
  const deleteMeeting = useCallback((m) => deleteItem('meetings', m, setMeetings), [deleteItem]);

  const saveSetting = useCallback(async (docId, data) => {
    try {
      await setDoc(doc(db, 'settings', docId), data, { merge: true });
    } catch (err) {
      console.error('Error saving setting:', err);
      throw err;
    }
  }, []);

  // Keep settings.registration.departments (used by the public registration
  // dropdowns) in sync with the departments collection. Only admins may write
  // settings (firestore.rules), so gate on admin — otherwise regular and
  // logged-out visitors hit permission-denied + an unhandled promise rejection.
  useEffect(() => {
    if (!amAdmin) return;
    if (!departments || departments.length === 0) return;
    const deptNames = departments.map(d => d.name).filter(Boolean);
    const currentReg = settings.registration || {};
    if (JSON.stringify(currentReg.departments) !== JSON.stringify(deptNames)) {
      saveSetting('registration', { departments: deptNames }).catch((err) => {
        console.warn('Failed to sync departments into settings:', err);
      });
    }
  }, [departments, settings, amAdmin, saveSetting]);

  const subscribeTasks = useCallback((projectId, callback) => onSnapshot(
    collection(db, 'projects', String(projectId), 'tasks'),
    (snap) => callback(toList(snap).sort((a, b) => (a.order || 0) - (b.order || 0))),
    (err) => {
      console.error(`Error subscribing to tasks for ${projectId}:`, err);
      callback([]);
    },
  ), []);

  /* ---------------- Chat (projects/{id}/messages, events/{id}/messages) ----------------
     Who can read/post is enforced by canUseChat() in firestore.rules; the UI
     gates on isChatMember() (utils/chat.js), which mirrors it. Unread badges
     come from chatMeta/{kind}_{id} (stamped by the chatMessageSent function:
     lastAt, lastBy, count) compared with notificationState/{uid}.chatSeen
     (when you last looked) and .chatSeenN (the count then). */
  const [chatMeta, setChatMeta] = useState({});
  const [chatSeen, setChatSeen] = useState({});
  const [chatSeenN, setChatSeenN] = useState({});
  // notificationState/{uid}.ideasSeen: when you last read each of your suggestions' answers.
  const [ideasSeen, setIdeasSeen] = useState({});
  const chatMetaRef = useRef({});
  useEffect(() => { chatMetaRef.current = chatMeta; }, [chatMeta]);

  // The newest `count` messages (the chat pages back with "Load earlier messages").
  const subscribeChat = useCallback((kind, id, callback, count = CHAT_PAGE) => {
    const q = query(collection(db, kind, String(id), 'messages'), orderBy('createdAt', 'asc'), limitToLast(count));
    return onSnapshot(q, (snap) => {
      callback(snap.docs.map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        return { ...data, id: d.id, createdAt: data.createdAt?.toMillis?.() ?? Date.now(), pending: d.metadata.hasPendingWrites };
      }));
    }, (err) => {
      console.warn(`chat subscription failed for ${chatKey(kind, id)}:`, err.message);
      callback(null, err);
    });
  }, []);

  const sendChatMessage = useCallback(async (kind, id, { text = '', photo = '', photoPath = '', mentions = [], poll = null, replyTo = null }) => {
    const me = userRef.current;
    if (!me?.id) throw new Error('Sign in to chat.');
    const message = {
      author: String(me.id),
      authorName: String(me.name || me.email || 'Member').slice(0, 100),
      text: String(text).trim(),
      photo: photo || '',
      // A photo in Cloud Storage (src/firebase/chatPhotos.js) instead of inline.
      ...(photoPath ? { photoPath: String(photoPath) } : {}),
      mentions: Array.isArray(mentions) ? mentions.slice(0, 20) : [],
      // Optional poll: { question, options[2..6] } — votes live in .../votes/{uid}.
      ...(poll ? { poll: { question: String(poll.question).trim(), options: poll.options.map((o) => String(o).trim()) } } : {}),
      // Answering an earlier message: { id, author, text snippet } (utils/chat.js replyRef).
      ...(replyTo?.id ? { replyTo } : {}),
    };
    const ref = await addDoc(collection(db, kind, String(id), 'messages'), { ...message, createdAt: serverTimestamp() });
    announceChatMessage(kind, String(id), ref.id);
  }, []);

  // Poll votes: projects|events/{id}/messages/{msgId}/votes/{uid} = { option, at }.
  const subscribeVotes = useCallback((kind, id, msgId, callback) => onSnapshot(
    collection(db, kind, String(id), 'messages', String(msgId), 'votes'),
    (snap) => callback(snap.docs.map((d) => ({ uid: d.id, option: d.data().option }))),
    (err) => { console.warn('votes subscription failed:', err.message); callback([]); },
  ), []);

  /** Vote for option index, or take your vote back with null. */
  const castVote = useCallback(async (kind, id, msgId, option) => {
    const uid = userRef.current?.id;
    if (!uid) return;
    const ref = doc(db, kind, String(id), 'messages', String(msgId), 'votes', String(uid));
    if (option == null) await deleteDoc(ref);
    else await setDoc(ref, { option, at: serverTimestamp() });
  }, []);

  /** Your reactions on a message: the whole list after a tap ([] takes them all back). */
  const setMyReactions = useCallback(async (kind, id, msgId, list) => {
    const uid = userRef.current?.id;
    if (!uid) return;
    await updateDoc(doc(db, kind, String(id), 'messages', String(msgId)),
      { [`reactions.${uid}`]: Array.isArray(list) && list.length ? list : deleteField() });
  }, []);

  /** Pin or unpin a message (the item's people or an admin — firestore.rules isPinChange). */
  const setMessagePinned = useCallback(async (kind, id, msgId, pinned) => {
    const uid = userRef.current?.id;
    if (!uid) return;
    await updateDoc(doc(db, kind, String(id), 'messages', String(msgId)), pinned
      ? { pinnedAt: serverTimestamp(), pinnedBy: String(uid) }
      : { pinnedAt: deleteField(), pinnedBy: deleteField() });
  }, []);

  /** A chat's pinned messages, newest pin first (only pinned docs are read). */
  const subscribePinned = useCallback((kind, id, callback) => onSnapshot(
    query(collection(db, kind, String(id), 'messages'), orderBy('pinnedAt', 'desc'), limit(10)),
    (snap) => callback(snap.docs.map((d) => {
      const data = d.data({ serverTimestamps: 'estimate' });
      return { ...data, id: d.id, createdAt: data.createdAt?.toMillis?.() ?? Date.now() };
    })),
    (err) => { console.warn('pinned messages subscription failed:', err.message); callback([]); },
  ), []);

  /** Delete a message, and its stored photo if it has one (after the doc). */
  const deleteChatMessage = useCallback(async (kind, id, msgId, photoPath = '') => {
    await deleteDoc(doc(db, kind, String(id), 'messages', String(msgId)));
    if (photoPath) await deleteChatPhoto(photoPath);
  }, []);

  // Unread state: the last-message stamps (no text) of this member's own chats
  // only — asked for by id, 30 at a time — and their own seen-times. (It used
  // to listen to the whole chatMeta collection: every chat ever, on every visit.)
  const chatKeysWanted = useMemo(() => myChatKeys(projects, events, currentUser).join('|'), [projects, events, currentUser]);
  useEffect(() => {
    if (!db || !authState?.approved || !authState?.uid || !chatKeysWanted) { setChatMeta({}); return undefined; }
    const keys = chatKeysWanted.split('|');
    const parts = new Map();
    const unsubs = [];
    for (let i = 0; i < keys.length; i += 30) {
      const chunk = keys.slice(i, i + 30);
      unsubs.push(onSnapshot(query(collection(db, 'chatMeta'), where(documentId(), 'in', chunk)), (snap) => {
        parts.set(i, snap.docs.map((d) => [d.id, d.data()]));
        setChatMeta(Object.fromEntries([...parts.values()].flat()));
      }, (err) => console.warn('chatMeta subscription failed:', err.message)));
    }
    return () => unsubs.forEach((u) => u());
  }, [authState?.approved, authState?.uid, chatKeysWanted]);
  useEffect(() => {
    if (!db || !authState?.approved || !authState?.uid) return undefined;
    return onSnapshot(doc(db, 'notificationState', String(authState.uid)), (snap) => {
      const data = snap.exists() ? snap.data() : {};
      setChatSeen(data.chatSeen || {});
      setChatSeenN(data.chatSeenN || {});
      setIdeasSeen(data.ideasSeen || {});
    }, (err) => console.warn('chatSeen subscription failed:', err.message));
  }, [authState?.approved, authState?.uid]);

  // Seen now, and how many messages the chat had (for "3 new" next time).
  // Written only when something changed, so an open chat costs one write per new message.
  const markChatSeen = useCallback((kind, id) => {
    const uid = userRef.current?.id;
    if (!uid) return;
    const key = chatKey(kind, id);
    const now = Date.now();
    const n = Number(chatMetaRef.current[key]?.count);
    setChatSeen((s) => ({ ...s, [key]: now }));
    if (Number.isFinite(n)) setChatSeenN((s) => ({ ...s, [key]: n }));
    setDoc(doc(db, 'notificationState', String(uid)), {
      chatSeen: { [key]: now },
      ...(Number.isFinite(n) ? { chatSeenN: { [key]: n } } : {}),
    }, { merge: true }).catch((err) => console.warn('markChatSeen failed:', err.message));
  }, []);

  // The author has read the answer to their suggestion (clears the Needs you row).
  const markIdeaSeen = useCallback((id) => {
    const uid = userRef.current?.id;
    if (!uid || !id) return;
    const now = Date.now();
    setIdeasSeen((s) => ({ ...s, [id]: now }));
    setDoc(doc(db, 'notificationState', String(uid)), { ideasSeen: { [id]: now } }, { merge: true })
      .catch((err) => console.warn('markIdeaSeen failed:', err.message));
  }, []);

  // Chats with something new for this member. Admins can open every chat, but
  // only chats they're actually part of count here — otherwise every message
  // anywhere would light up an admin's badges.
  const unreadChats = useMemo(() => {
    if (!currentUser?.id) return {};
    const me = { ...currentUser, isAdmin: false };
    const out = {};
    const scan = (kind, list) => (Array.isArray(list) ? list : []).forEach((item) => {
      if (!item?.id) return;
      const key = chatKey(kind, item.id);
      // The number of new messages when it's known, else true (a dot).
      if (chatMeta[key] && isChatMember(kind, item, me) && isUnread(chatMeta[key], chatSeen[key], currentUser.id)) {
        out[key] = unreadCount(chatMeta[key], chatSeenN[key]) || true;
      }
    });
    scan('projects', projects);
    scan('events', events);
    return out;
  }, [currentUser, projects, events, chatMeta, chatSeen, chatSeenN]);

  /* ---------------- Meeting action items (actions/{id}) ----------------
     { meetingId, meetingTitle, text, assignee, dueDate, done, doneAt,
       createdBy, createdAt, projectId?, taskId? } — see firestore.rules. The
     server stamps dueReminderSentAt when it sends the "due tomorrow" ping; the
     app clears it when the due date or assignee changes. */
  const subscribeActions = useCallback((field, value, callback) => {
    if (!value) { callback([]); return () => {}; }
    return onSnapshot(query(collection(db, 'actions'), where(field, '==', String(value))),
      (snap) => callback(toList(snap)),
      (err) => { console.warn('actions subscription failed:', err.message); callback([]); });
  }, []);
  const subscribeMeetingActions = useCallback((meetingId, cb) => subscribeActions('meetingId', meetingId, cb), [subscribeActions]);
  const subscribeMyActions = useCallback((uid, cb) => subscribeActions('assignee', uid, cb), [subscribeActions]);

  /** Create (no id) or update an action item. Returns its id. */
  const saveAction = useCallback(async (action) => {
    const isNew = !action.id;
    const id = action.id || generateId('act');
    const me = String(userRef.current?.id || '');
    const fields = {
      meetingId: String(action.meetingId), meetingTitle: String(action.meetingTitle || '').slice(0, 200),
      text: String(action.text || '').trim().slice(0, 500), assignee: String(action.assignee || ''),
      dueDate: action.dueDate || '', done: !!action.done,
    };
    if (isNew) {
      await setDoc(doc(db, 'actions', id), { ...fields, createdBy: me, createdAt: new Date().toISOString() });
      if (fields.assignee && fields.assignee !== me) announceAction(id);
    } else {
      const prev = action.prev || {};
      const reset = prev.dueDate !== fields.dueDate || prev.assignee !== fields.assignee;
      await updateDoc(doc(db, 'actions', id), { ...fields, ...(reset ? { dueReminderSentAt: deleteField() } : {}) });
    }
    return id;
  }, []);

  /** Tick / untick — the assignee may do this even if they can't edit the item. */
  const setActionDone = useCallback(async (action, done) => {
    await updateDoc(doc(db, 'actions', String(action.id)), { done: !!done, doneAt: done ? new Date().toISOString() : '' });
  }, []);

  const deleteAction = useCallback(async (action) => {
    await deleteDoc(doc(db, 'actions', String(action.id)));
  }, []);

  /* ---------------- Project templates (templates/{id}) ---------------- */
  const [templates, setTemplates] = useState([]);
  useEffect(() => {
    if (!db || !authState?.approved) return undefined;
    return onSnapshot(collection(db, 'templates'), (snap) => {
      setTemplates(toList(snap).sort((a, b) => String(a.name).localeCompare(String(b.name))));
    }, (err) => console.warn('templates subscription failed:', err.message));
  }, [authState?.approved]);

  /** Admin: save a template ({ name, description, tasks }); returns its id. */
  const saveTemplate = useCallback(async (template) => {
    const id = template.id || generateId('tpl');
    await setDoc(doc(db, 'templates', id), {
      id, name: template.name, description: template.description || '', tasks: template.tasks || [],
      createdBy: String(userRef.current?.id || ''), createdAt: template.createdAt || new Date().toISOString(),
      ...(template.sourceProjectId ? { sourceProjectId: String(template.sourceProjectId) } : {}),
    });
    return id;
  }, []);

  const deleteTemplate = useCallback(async (template) => {
    await deleteDoc(doc(db, 'templates', String(template.id)));
  }, []);

  /* ---------------- Kudos (kudos/{from_to_kind_item}) ----------------
     All kudos, newest first, live — they're small and shown on profiles,
     department pages and the term summary. */
  const [kudos, setKudos] = useState([]);
  useEffect(() => {
    if (!db || !authState?.approved) return undefined;
    const q = query(collection(db, 'kudos'), orderBy('createdAt', 'desc'), limit(1000));
    return onSnapshot(q, (snap) => {
      setKudos(snap.docs.map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        return { ...data, id: d.id, createdAt: data.createdAt?.toMillis?.() ?? Date.now() };
      }));
    }, (err) => console.warn('kudos subscription failed:', err.message));
  }, [authState?.approved]);

  /** Thank `to` (a member id). kind: projects | tasks | events | general. Throws if already thanked. */
  const sendKudos = useCallback(async ({ to, kind, itemId, itemTitle = '', message = '' }) => {
    const me = userRef.current;
    if (!me?.id) throw new Error('Sign in first.');
    const from = String(me.id);
    const id = makeKudosId(from, String(to), kind, String(itemId));
    // Create-only: the rules refuse an update, so a repeat thanks fails
    // (permission-denied) instead of silently overwriting the first.
    await setDoc(doc(db, 'kudos', id), {
      from,
      fromName: String(me.name || me.email || 'A teammate').slice(0, 100),
      to: String(to), kind, itemId: String(itemId),
      itemTitle: String(itemTitle || '').slice(0, 120),
      message: String(message || '').trim().slice(0, 280),
      createdAt: serverTimestamp(),
    });
    announceKudos(id);
    return id;
  }, []);

  const deleteKudos = useCallback(async (id) => {
    await deleteDoc(doc(db, 'kudos', String(id)));
  }, []);

  /* ---------------- Requests (requests/{id}, functions/requests.js) ----------------
     Asking someone for a meeting or a project. Two live queries (sent to me,
     sent by me) — the rules let only the two of them read one. Accepting runs
     on the server (requestDecide), which creates the item in the recipient's
     name under the normal approval rules. */
  const [requestsTo, setRequestsTo] = useState([]);
  const [requestsFrom, setRequestsFrom] = useState([]);
  useEffect(() => {
    const uid = authState?.uid;
    if (!db || !authState?.approved || !uid) { setRequestsTo([]); setRequestsFrom([]); return undefined; }
    const listen = (field, set) => onSnapshot(query(collection(db, 'requests'), where(field, '==', String(uid))), (snap) => {
      set(snap.docs.map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        return { ...data, id: d.id, createdAt: data.createdAt?.toMillis?.() ?? Date.now() };
      }));
    }, (err) => console.warn(`requests (${field}) subscription failed:`, err.message));
    const a = listen('to', setRequestsTo);
    const b = listen('from', setRequestsFrom);
    return () => { a(); b(); };
  }, [authState?.approved, authState?.uid]);
  const requests = useMemo(() => {
    const byId = new Map([...requestsFrom, ...requestsTo].map((r) => [r.id, r]));
    return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
  }, [requestsTo, requestsFrom]);

  /**
   * Ask `to` (a member) for a meeting (kind 'meeting', 1–3 slots
   * {date, startTime, endTime}) or a project (kind 'project', optional dueDate).
   */
  const sendRequest = useCallback(async ({ to, kind, title, note = '', slots = [], dueDate = '', location = '' }) => {
    const uid = authState?.uid;
    if (!uid) throw new Error('Sign in first.');
    const target = String(to?.uid || to?.id || to || '');
    if (!target || target === String(uid)) throw new Error('Choose someone else.');
    const id = generateId('rq');
    const clean = (v, n) => String(v || '').trim().slice(0, n);
    await setDoc(doc(db, 'requests', id), withoutUndefined({
      id, kind, from: String(uid), to: target,
      title: clean(title, 120),
      note: clean(note, 1000),
      ...(kind === 'meeting'
        ? { slots: slots.filter((x) => x?.date).slice(0, 3).map((x) => ({ date: x.date, startTime: x.startTime || '', endTime: x.endTime || '' })), location: clean(location, 120) }
        : { dueDate: dueDate || '' }),
      department: to?.department ? String(to.department).slice(0, 80) : undefined,
      status: 'pending',
      createdAt: serverTimestamp(),
    }));
    announceRequest(id);
    return id;
  }, [authState?.uid]);

  /** Withdraw your own pending request. */
  const cancelRequest = useCallback(async (id) => {
    await updateDoc(doc(db, 'requests', String(id)), { status: 'cancelled', decidedAt: new Date().toISOString() });
  }, []);

  /** Accept (with a slot index for a meeting) or decline (with an optional note) a request sent to you. */
  const decideRequest = useCallback((id, { accept, slot = null, note = '' }) => decideRequestFn({ id, accept, slot, note }), []);

  // Task saves are field-level patches too (see saveItem). With opts.base —
  // the task as the caller last saw it (an edit form's copy, or the card being
  // dragged) — only fields that differ from it are written, so a drag or an
  // edit can't revert what someone else changed meanwhile. A field merely
  // missing from `task` is left alone (the edit form doesn't carry every field,
  // e.g. the reminder stamp); `field: undefined` deletes it. No base = create.
  // A project's progress follows its tasks wherever one is ticked, added or
  // removed — the dashboard's "Done" included, not only on the project page —
  // so every screen shows the same number. Skipped for a manual override
  // (progressManual), and quietly if the caller may not edit the project.
  const projectsRef = useRef(projects);
  useEffect(() => { projectsRef.current = projects; }, [projects]);
  const refreshProgress = useCallback(async (projectId) => {
    const project = (projectsRef.current || []).find((p) => String(p.id) === String(projectId));
    if (!project || project.progressManual) return;
    try {
      const snap = await getDocs(collection(db, 'projects', String(projectId), 'tasks'));
      const progress = progressFromTasks(snap.docs.map((d) => d.data()));
      if (progress === null || progress === project.progress) return;
      await updateDoc(doc(db, 'projects', String(projectId)), { progress });
    } catch (err) {
      console.warn('progress not updated:', err.message);
    }
  }, []);

  const saveTask = useCallback(async (projectId, taskIn, opts = {}) => {
    // doneAt follows the status (Friday wins in department groups count by it).
    const task = withDoneAt(opts.base || (taskIn.doneAt ? taskIn : null), taskIn);
    const docRef = doc(db, 'projects', String(projectId), 'tasks', String(task.id));
    if (opts.base) {
      const patch = computeSavePatch(opts.base, task);
      if (isEmptyPatch(patch)) return;
      await updateDoc(docRef, ...toUpdateArgs(patch, { FieldPath, deleteField }));
      if ((opts.base.status || '') !== (task.status || '')) refreshProgress(projectId);
    } else {
      await setDoc(docRef, withoutUndefined(task));
      refreshProgress(projectId);
    }
  }, [refreshProgress]);

  /** Turn an action item into a task on a project's board (and remember the link). */
  const sendActionToProject = useCallback(async (action, project) => {
    const taskId = generateId('task');
    await saveTask(project.id, {
      id: taskId, title: action.text,
      description: action.meetingTitle ? `From the meeting “${action.meetingTitle}”.` : '',
      status: 'todo', assignedTo: action.assignee || '', order: Date.now(), createdAt: new Date().toISOString(),
      ...(action.dueDate ? { dueDate: action.dueDate } : {}),
      // The task links back to its meeting ("From the meeting …" on the board).
      ...(action.meetingId ? { fromMeeting: { id: String(action.meetingId), title: String(action.meetingTitle || '').slice(0, 120) } } : {}),
    });
    await updateDoc(doc(db, 'actions', String(action.id)), { projectId: String(project.id), taskId });
    return taskId;
  }, [saveTask]);

  const deleteTask = useCallback(async (projectId, taskId) => {
    await deleteDoc(doc(db, 'projects', String(projectId), 'tasks', String(taskId)));
    refreshProgress(projectId);
  }, [refreshProgress]);

  // Every task assigned to `uid` across all projects (for the "My Work" view).
  // Uses a collection-group query, so it needs the collection-group `tasks`
  // rule + the assignedTo index (see firestore.rules / firestore.indexes.json).
  // Fails safe: if the index is still building or rules deny, returns [].
  const subscribeMyTasks = useCallback((uid, callback) => {
    if (!uid || !db) { callback([]); return () => {}; }
    try {
      const q = query(collectionGroup(db, 'tasks'), where('assignedTo', '==', uid));
      return onSnapshot(q, (snap) => {
        callback(snap.docs.map((d) => ({ ...d.data(), id: d.id, projectId: d.ref.parent.parent?.id })));
      }, (err) => {
        console.warn('subscribeMyTasks failed (task index/rules may be pending):', err.message);
        callback([]);
      });
    } catch (err) {
      console.warn('subscribeMyTasks error:', err);
      callback([]);
      return () => {};
    }
  }, []);

  // Per-user notification read/cleared state, stored in Firestore so the bell is
  // consistent across a member's devices (it used to be localStorage-only, i.e.
  // per-device). State is append-only in practice — you never "un-read" a
  // notification — so consumers union incoming ids rather than replace.
  const subscribeNotificationState = useCallback((uid, callback) => {
    if (!uid) { callback(null); return () => {}; }
    return onSnapshot(doc(db, 'notificationState', String(uid)), (snap) => {
      callback(snap.exists() ? snap.data() : { readIds: [], clearedIds: [] });
    }, (err) => { console.warn('notificationState subscription failed:', err.message); callback(null); });
  }, []);

  const saveNotificationState = useCallback(async (uid, data) => {
    if (!uid) return;
    try {
      // merge so writing just { readIds } leaves clearedIds intact and vice-versa.
      await setDoc(doc(db, 'notificationState', String(uid)), data, { merge: true });
    } catch (err) {
      console.warn('saveNotificationState failed:', err.message);
    }
  }, []);

  // Website usage (see utils/usage.js): add one day's batch to the member's own
  // usage/{uid}_{date} doc. Increments, so several tabs/devices add up.
  // Best-effort: a failed write just loses a few minutes of stats, never
  // bothers the member.
  const recordUsage = useCallback(async (uid, date, day) => {
    if (!uid) return;
    try {
      await setDoc(doc(db, 'usage', `${uid}_${date}`), { ...toUsageWrite(String(uid), date, day, increment), lastAt: serverTimestamp() }, { merge: true });
    } catch (err) {
      console.warn('recordUsage failed:', err.message);
    }
  }, []);

  // Admin-only: every usage doc from `fromDate` (YYYY-MM-DD) on. One read per
  // member per active day, fetched once per view (not a live listener).
  const fetchUsage = useCallback(async (fromDate) => {
    const snap = await getDocs(query(collection(db, 'usage'), where('date', '>=', fromDate)));
    return snap.docs.map((d) => d.data());
  }, []);

  // Admin-only feed of the audit trail (approvals, rejections, promotions, email
  // changes), newest first. Written server-side by Cloud Functions; the rules
  // allow only admins to read it, so non-admin callers get an empty list.
  const subscribeAuditLog = useCallback((callback, max = 50) => onSnapshot(
    query(collection(db, 'auditLog'), orderBy('at', 'desc'), limit(max)),
    (snap) => callback(toList(snap)),
    (err) => { console.warn('auditLog subscription failed:', err.message); callback([]); },
  ), []);

  // Admin-only: every audit entry with one of `actions`, for features that need
  // a full history of one kind rather than the recent-activity window (orphan
  // alerts, who decided each application). `in` on one field needs no
  // composite index.
  const subscribeAuditByAction = useCallback((actions, callback) => onSnapshot(
    query(collection(db, 'auditLog'), where('action', 'in', actions)),
    (snap) => callback(toList(snap)),
    (err) => { console.warn('auditLog subscription failed:', err.message); callback([]); },
  ), []);

  // Orphaned-account alerts written by syncDirectory (an approved Auth account
  // with no member doc — full PII access while invisible to the app).
  const subscribeOrphanAlerts = useCallback(
    (callback) => subscribeAuditByAction(['orphaned_account_detected'], callback),
    [subscribeAuditByAction],
  );

  // Approve/reject decisions, so Applications can show who decided and when.
  const subscribeApplicationDecisions = useCallback(
    (callback) => subscribeAuditByAction(['member_approved', 'application_rejected'], callback),
    [subscribeAuditByAction],
  );

  // Bulk version of saveItem for cascades (renaming a department / event type
  // relabels every member / event using it). Same field-level patches as
  // saveItem, relative to the live items — a whole-document batch.set here
  // would wipe anything written meanwhile on any of those docs (RSVPs on an
  // event, a member's Telegram link).
  // Resolves false when the batch failed (nothing was written), else true.
  const batchUpdateItems = useCallback(async (colName, itemsToUpdate, localSetter) => {
    if (!itemsToUpdate || itemsToUpdate.length === 0) return true;
    const liveList = liveRef.current[colName] || [];
    const writes = itemsToUpdate
      .map((item) => {
        const live = liveList.find((i) => i && i.id === item.id);
        return live ? { item, live, patch: computeSavePatch(live, item) } : null;
      })
      .filter((w) => w && !isEmptyPatch(w.patch));
    if (writes.length === 0) return true;
    const byId = new Map(writes.map((w) => [w.item.id, applyPatch(w.live, w.patch)]));
    localSetter((prev) => prev.map((i) => byId.get(i.id) || i));
    try {
      const batch = writeBatch(db);
      writes.forEach(({ item, patch }) => {
        batch.update(doc(db, colName, String(item.id)), ...toUpdateArgs(patch, { FieldPath, deleteField }));
      });
      await batch.commit();
      if (colName === 'members') {
        announceMemberChange(writes.filter((w) => touchesDirectory(w.live, byId.get(w.item.id))).map((w) => w.item.id));
      }
    } catch (err) {
      console.error(`Error batch updating ${colName}:`, err);
      // The batch is atomic: nothing was written, so restore the live copies.
      const liveById = new Map(writes.map((w) => [w.item.id, w.live]));
      localSetter((prev) => prev.map((i) => liveById.get(i.id) || i));
      notify('Could not update the related items. Please try again.', 'error');
      return false;
    }
    return true;
  }, [notify]);

  const batchUpdateMembers = useCallback((items) => batchUpdateItems('members', items, setMembers), [batchUpdateItems]);
  const batchUpdateEvents = useCallback((items) => batchUpdateItems('events', items, setEvents), [batchUpdateItems]);

  // Note: auto-archiving of completed projects is handled server-side by the
  // archiveCompletedProjects scheduled Cloud Function (every 15 min), rather
  // than a client-side interval that fires in every open tab.

  // Archived (former) members stay in `members` for the Team → Archive view
  // and history lookups; every picker, list and count uses this instead.
  const activeMembers = useMemo(
    () => (Array.isArray(members) ? members : []).filter((m) => m && !isArchivedMember(m)),
    [members]
  );

  // Each context value is memoized on its own slices only.
  const session = useMemo(() => ({
    currentUser,
    authLoading,
    dataReady,
    error,
    isCloudConnected: !!db,
    isOwner: ownerInfo.isOwner,
    ownerConfigured: ownerInfo.ownerConfigured,
  }), [currentUser, authLoading, dataReady, error, ownerInfo]);

  const people = useMemo(() => ({
    members, activeMembers, directory, departments, settings, eventTypes, applications, suggestions, templates,
  }), [members, activeMembers, directory, departments, settings, eventTypes, applications, suggestions, templates]);

  const work = useMemo(() => ({
    projects, events, meetings, notices, kudos, requests, historyReady, requestHistory,
  }), [projects, events, meetings, notices, kudos, requests, historyReady, requestHistory]);

  const chatState = useMemo(() => ({ chatMeta, chatSeen, unreadChats, ideasSeen }), [chatMeta, chatSeen, unreadChats, ideasSeen]);

  const actions = useMemo(() => ({
    saveMember, deleteMember, archiveMember, restoreMember, promoteToAdmin, removeAdmin, fetchAdminRoster,
    saveProject, deleteProject, joinProject, leaveProject, setGoing,
    getMemberActivity, nudgeMember,
    saveEvent, deleteEvent, saveNotice, deleteNotice,
    saveDepartment, deleteDepartment, saveEventType, deleteEventType,
    saveApplication, deleteApplication, saveSuggestion, deleteSuggestion, answerSuggestion, markIdeaSeen,
    saveMeeting, deleteMeeting, saveSetting,
    subscribeTasks, saveTask, deleteTask, subscribeMyTasks,
    subscribeNotificationState, saveNotificationState,
    subscribeAuditLog, subscribeMeetingActions, subscribeMyActions, saveAction, setActionDone, deleteAction,
    sendActionToProject, addProjectResource, removeProjectResource,
    saveTemplate, deleteTemplate, sendKudos, deleteKudos, sendRequest, cancelRequest, decideRequest,
    subscribeChat, subscribeVotes, castVote, sendChatMessage, deleteChatMessage, markChatSeen, setMyReactions, setMessagePinned, subscribePinned,
    recordUsage, fetchUsage, subscribeOrphanAlerts, subscribeApplicationDecisions,
    batchUpdateMembers, batchUpdateEvents,
    login, register, signUp: register, logout, approveMember, rejectApplication, resetPassword, changePassword,
    checkPasswordPolicy, getMinPasswordLength, changeMemberEmail, connectTelegram, loginWithGoogle, adminTelegramLink,
  }), [
    saveMember, deleteMember, archiveMember, restoreMember, promoteToAdmin, removeAdmin,
    saveProject, deleteProject, joinProject, leaveProject, setGoing, getMemberActivity, nudgeMember,
    saveEvent, deleteEvent, saveNotice, deleteNotice, saveDepartment, deleteDepartment,
    saveEventType, deleteEventType, saveApplication, deleteApplication, saveSuggestion, deleteSuggestion, answerSuggestion, markIdeaSeen,
    saveMeeting, deleteMeeting, saveSetting, subscribeTasks, saveTask, deleteTask, subscribeMyTasks,
    subscribeNotificationState, saveNotificationState,
    subscribeAuditLog, subscribeMeetingActions, subscribeMyActions, saveAction, setActionDone, deleteAction,
    sendActionToProject, addProjectResource, removeProjectResource, saveTemplate, deleteTemplate, sendKudos, deleteKudos,
    sendRequest, cancelRequest, decideRequest,
    subscribeChat, subscribeVotes, castVote, sendChatMessage, deleteChatMessage, markChatSeen, setMyReactions, setMessagePinned, subscribePinned,
    recordUsage, fetchUsage, subscribeOrphanAlerts, subscribeApplicationDecisions, batchUpdateMembers, batchUpdateEvents,
    login, register, logout, approveMember, rejectApplication, resetPassword, changePassword,
    checkPasswordPolicy, getMinPasswordLength, changeMemberEmail, connectTelegram, loginWithGoogle, adminTelegramLink,
  ]);

  return (
    <SessionContext.Provider value={session}>
      <PeopleContext.Provider value={people}>
        <WorkContext.Provider value={work}>
          <ChatStateContext.Provider value={chatState}>
            <ActionsContext.Provider value={actions}>
              {children}
            </ActionsContext.Provider>
          </ChatStateContext.Provider>
        </WorkContext.Provider>
      </PeopleContext.Provider>
    </SessionContext.Provider>
  );
}

/**
 * @typedef {Object} SaveOptions
 * @property {Object}  [base]   The item as the editor first saw it (an edit
 *   form's starting copy). Only fields changed relative to it are written, and
 *   fields removed from it are deleted. Pass it from every edit form, so a save
 *   can't revert what others changed while the form was open.
 * @property {boolean} [silent] Skip the Telegram notice.
 */

/**
 * @typedef {Object} Member A person in the org. Extra profile fields (phone,
 *   birthDate, telegram, skills, interests, socialLinks, …) are omitted here.
 * @property {string} id             Firestore doc id (== auth uid for real accounts).
 * @property {string} [uid]          Auth uid, when present.
 * @property {string} name
 * @property {string} email
 * @property {string} role           e.g. "Member", "Events Officer", "Admin".
 * @property {boolean} [isAdmin]     UI-only mirror; the trusted source is the custom claim.
 * @property {string} [department]
 * @property {string} [branch]
 * @property {string} [city]
 * @property {string|null} [reportsTo] Manager's member id (drives the org chart).
 * @property {string} [telegramChatId] Set once the member links the Telegram bot.
 *
 * @typedef {Object} Project
 * @property {string} id
 * @property {string} title
 * @property {'proposed'|'todo'|'in-progress'|'done'|'archived'|'denied'} status
 * @property {'low'|'medium'|'high'|'urgent'} [priority]
 * @property {number} [progress]     0–100; auto-derived from tasks unless progressManual.
 * @property {string[]} [assignedMembers] Member ids (legacy data may hold names).
 * @property {string} [createdBy]    Creator's uid/email.
 * @property {string} [proposedBy]   Proposer's uid (member proposals).
 * @property {string|null} [proposedTo] Manager the proposal is routed to for approval.
 * @property {Object} [report]       Legacy completion report (satisfaction/budget/opinion). No longer
 *                                   collected or shown (removed 2026-10-31); old docs may still carry it.
 *
 * @typedef {Object} EventItem
 * @property {string} id
 * @property {string} title
 * @property {string} [status]       'proposed' | 'upcoming' | 'archived' | 'denied' | …
 * @property {string} [organizer]
 * @property {string[]} [assignedMembers]
 *
 * @typedef {Object} Meeting
 * @property {string} id
 * @property {string} title
 * @property {string} [date]         Tashkent-local YYYY-MM-DD.
 * @property {string} [startTime]    HH:mm.
 * @property {string} [status]
 * @property {string[]} [attendees]
 *
 * @typedef {Object} Notice
 * @property {string} id
 * @property {string} title
 * @property {string} [body]
 * @property {'important'|'info'} [tone]
 * @property {string} startsAt       ISO time it starts showing.
 * @property {string|null} [endsAt]  ISO time it stops; none = until an admin deletes it.
 * @property {boolean} [telegram]    Also send on Telegram (once, when it starts).
 */

/**
 * The value provided by {@link DataProvider}. Every handler has a stable identity
 * (useCallback), so the context value changes only when a data slice changes.
 *
 * State slices are live mirrors of Firestore. All `save*`/`delete*` handlers do an
 * optimistic local update and persist to Firestore — surfacing permission/quota
 * failures as toasts. Projects, events and meetings hold recent and
 * open items until a screen calls useHistory() (see utils/liveWindow.js).
 *
 * @typedef {Object} DataContextValue
 * @property {Member[]} members      Everyone, including archived (former) members.
 * @property {Member[]} activeMembers  `members` minus archived — use for pickers, lists and counts.
 * @property {{id:string,name:string,role:string,department:string}[]} directory Public, non-PII subset.
 * @property {Project[]} projects
 * @property {EventItem[]} events
 * @property {Notice[]} notices  Dashboard notices (the newest 30; live ones via liveNotices())
 * @property {{id:string,name:string}[]} departments
 * @property {Object[]} eventTypes
 * @property {Object[]} applications  Pending/decided registrations (admin-only reads).
 * @property {Object[]} suggestions   Member feedback (own for members, all for admins).
 * @property {Meeting[]} meetings
 * @property {Object} settings        Keyed by settings doc id (e.g. `registration`).
 * @property {boolean} dataReady  True once every approved-only subscription has
 *   delivered its first snapshot (or errored), i.e. the workspace has its data.
 *   Resets to false on sign-out.
 * @property {?string} error
 * @property {boolean} isCloudConnected  True when Firestore is initialised (always, in a configured build).
 * @property {boolean} historyReady  True once useHistory() has loaded every project, event and meeting.
 * @property {() => void} requestHistory  What useHistory() calls; loads the history once per session.
 * @property {?Member} currentUser    Non-null only for an approved account.
 * @property {boolean} authLoading
 *
 * @property {(m: Member, opts?: SaveOptions) => void} saveMember
 * @property {(m: Member) => Promise<boolean>} deleteMember  Permanent (resolves false if the callable failed — it already toasted); revokes claims + Auth account before removing the doc.
 * @property {(m: Member) => Promise<void>} archiveMember  Offboard to former members; in cloud mode also revokes claims + tokens.
 * @property {(m: Member) => Promise<void>} restoreMember  Re-activate an archived member (approved claim only, never admin).
 * @property {(m: Member) => Promise<void>} promoteToAdmin  Admin-only: grant the `admin` claim server-side (audited). The only in-app route back to admin after restoreMember.
 * @property {(items: Member[]) => Promise<boolean>} batchUpdateMembers
 * @property {(p: Project, opts?: SaveOptions) => void} saveProject
 * @property {(p: Project) => void} deleteProject
 * @property {(p: Project) => Promise<boolean>} joinProject  Add the signed-in member to a running project.
 * @property {(p: Project) => Promise<boolean>} leaveProject Remove the signed-in member from a project.
 * @property {(e: EventItem, going: boolean) => Promise<boolean>} setGoing  RSVP the signed-in member to an event.
 * @property {() => Promise<{generatedAt: number, totals: Object, rows: Object[]}>} getMemberActivity  Admin-only member activity.
 * @property {(uid: string, name: string) => Promise<number>} nudgeMember  Admin-only Telegram nudge; resolves to messages sent.
 * @property {(e: EventItem, opts?: SaveOptions) => void} saveEvent
 * @property {(e: EventItem) => void} deleteEvent
 * @property {(items: EventItem[]) => Promise<boolean>} batchUpdateEvents
 * @property {(n: Notice, opts?: SaveOptions) => Promise<void>} saveNotice  Admins; sends it on Telegram (once, when it starts) if ticked.
 * @property {(n: Notice) => void} deleteNotice
 * @property {(d: Object) => Promise<boolean>} saveDepartment
 * @property {(d: Object|string) => Promise<boolean>} deleteDepartment
 * @property {(et: Object) => Promise<boolean>} saveEventType
 * @property {(et: Object) => Promise<boolean>} deleteEventType
 * @property {(app: Object) => void} saveApplication
 * @property {(app: Object) => void} deleteApplication
 * @property {(s: Object) => void} saveSuggestion
 * @property {(s: Object, opts?: SaveOptions) => Promise<void>} answerSuggestion  Admins: status / reply / outcome; tells the author privately.
 * @property {(id: string) => void} markIdeaSeen  The author read the answer to their suggestion.
 * @property {(s: Object) => void} deleteSuggestion
 * @property {(m: Meeting, opts?: SaveOptions) => void} saveMeeting
 * @property {(m: Meeting) => void} deleteMeeting
 * @property {(docId: string, data: Object) => Promise<void>} saveSetting
 *
 * @property {(projectId: string, cb: (tasks: Object[]) => void) => () => void} subscribeTasks
 * @property {(projectId: string, task: Object, opts?: {base?: Object}) => Promise<void>} saveTask  Field-level patch when given the base the edit started from; create otherwise.
 * @property {(projectId: string, taskId: string) => Promise<void>} deleteTask
 * @property {(uid: string, cb: (tasks: Object[]) => void) => () => void} subscribeMyTasks
 * @property {(uid: string, cb: (state: ?{readIds:string[],clearedIds:string[]}) => void) => () => void} subscribeNotificationState
 * @property {(uid: string, data: {readIds?:string[],clearedIds?:string[]}) => Promise<void>} saveNotificationState
 * @property {(cb: (entries: Object[]) => void, max?: number) => () => void} subscribeAuditLog  Admin-only audit trail.
 * @property {(kind: 'projects'|'events', id: string, cb: (msgs: Object[]|null, err?: Error) => void) => () => void} subscribeChat  Live messages of a project/event chat: the newest `count` (4th argument, default 50).
 * @property {(kind: string, id: string, msg: {text?: string, photo?: string, photoPath?: string, mentions?: string[]}) => Promise<void>} sendChatMessage
 * @property {(kind: string, id: string, msgId: string, photoPath?: string) => Promise<void>} deleteChatMessage  Author or admin (rules); removes its stored photo too.
 * @property {(kind: string, id: string) => void} markChatSeen
 * @property {(kind: string, id: string, msgId: string, list: string[]) => Promise<void>} setMyReactions
 * @property {(kind: string, id: string, msgId: string, pinned: boolean) => Promise<void>} setMessagePinned
 * @property {(kind: string, id: string, callback: Function) => Function} subscribePinned
 * @property {Object<string, number|true>} unreadChats  chatKey -> how many new messages (or true when the count is unknown), for chats the member is part of.
 * @property {Object<string, number>} ideasSeen  suggestion id -> when you last read its answer.
 * @property {(uid: string, date: string, day: Object) => Promise<void>} recordUsage  Add a day's usage batch to usage/{uid}_{date}.
 * @property {(fromDate: string) => Promise<Object[]>} fetchUsage  Admin-only: usage docs from a date on.
 * @property {(cb: (entries: Object[]) => void) => () => void} subscribeOrphanAlerts  Admin-only: syncDirectory's orphaned-account audit entries.
 * @property {(cb: (entries: Object[]) => void) => () => void} subscribeApplicationDecisions  Admin-only: member_approved / application_rejected audit entries.
 *
 * @property {(email: string, password: string) => Promise<Object>} login
 * @property {(emailOrData: string|Object, password?: string, name?: string, extra?: Object) => Promise<Object>} register
 * @property {DataContextValue['register']} signUp  Alias of register.
 * @property {() => Promise<void>} logout
 * @property {(uid: string, memberData: Object) => Promise<Object>} approveMember
 * @property {(uid: string, reason?: string) => Promise<Object>} rejectApplication
 * @property {(email: string) => Promise<Object>} resetPassword
 * @property {(currentPassword: string, newPassword: string) => Promise<Object>} changePassword
 * @property {(password: string) => Promise<?string>} checkPasswordPolicy  Validates against the LIVE server policy; null = OK, else a message. Fails open.
 * @property {() => Promise<?number>} getMinPasswordLength  Live minimum length for form labels; null when unknown.
 * @property {(uid: string, email: string) => Promise<Object>} changeMemberEmail
 * @property {() => Promise<Object>} connectTelegram
 * @property {(targetUid: string) => Promise<{url:string,name:string,expiresInDays:number}>} adminTelegramLink  Admin-only: a 7-day link to hand to a member who never signs in.
 */

/**
 * The narrow hooks return parts of {@link DataContextValue}:
 * @typedef {Pick<DataContextValue, 'currentUser'|'authLoading'|'dataReady'|'error'|'isCloudConnected'|'isOwner'|'ownerConfigured'>} SessionValue
 * @typedef {Pick<DataContextValue, 'members'|'activeMembers'|'directory'|'departments'|'settings'|'eventTypes'|'applications'|'suggestions'|'templates'>} PeopleValue
 * @typedef {Pick<DataContextValue, 'projects'|'events'|'meetings'|'notices'|'kudos'|'requests'|'historyReady'|'requestHistory'>} WorkValue
 * @typedef {DataContextValue} ActionsValue  The functions of DataContextValue.
 */

/* eslint-disable react-refresh/only-export-components */
/** Who is signed in, and whether the workspace has its data. @returns {SessionValue} */
export const useSession = () => useContext(SessionContext);
/** Members, directory, departments, settings, event types, applications, suggestions, templates. @returns {PeopleValue} */
export const usePeople = () => useContext(PeopleContext);
/** Projects, events, meetings, notices, kudos (recent unless history is loaded). @returns {WorkValue} */
export const useWork = () => useContext(WorkContext);
/** Unread chat markers. @returns {{chatMeta: Object, chatSeen: Object, unreadChats: Object<string, true>}} */
export const useChatState = () => useContext(ChatStateContext);
/** Every save / delete / subscribe function. Stable for the session. @returns {ActionsValue} */
export const useActions = () => useContext(ActionsContext);

/**
 * Everything at once. Re-renders on any change anywhere — prefer the narrow
 * hooks above in components that stay mounted.
 * @returns {DataContextValue}
 */
export const useData = () => ({ ...useSession(), ...usePeople(), ...useWork(), ...useChatState(), ...useActions() });

/**
 * Ask for the whole history of projects, events and meetings
 * (not just recent and open ones). Loads once per session, from the first time
 * any screen asks. `active` lets a screen ask only when it needs to (e.g. a
 * link to an item that isn't among the recent ones). Returns true once loaded.
 */
export function useHistory(active = true) {
  const { historyReady, requestHistory } = useWork();
  useEffect(() => { if (active) requestHistory(); }, [active, requestHistory]);
  return historyReady;
}
