import { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { db, isFirebaseConfigured } from '../firebase/config';
import { registerAccount, loginAccount, loginWithGoogle as loginWithGoogleFn, logoutAccount, subscribeToAuthState, approveMemberAccount, rejectApplicationAccount, sendPasswordReset, changeAccountPassword, changeMemberEmailAccount, archiveMemberAccount, restoreMemberAccount, deleteMemberAccount, promoteMemberToAdmin, fetchAdminRoster, removeAdminRights, checkPasswordPolicy as checkPasswordPolicyFn, getMinPasswordLength as getMinPasswordLengthFn } from '../firebase/auth';
import { notifyTelegram, connectTelegram as connectTelegramFn, adminTelegramLink as adminTelegramLinkFn, fetchMemberActivity, sendTelegramNudge, announceChatMessage, announceKudos, announceAction, announceRsvp } from '../firebase/telegram';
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
} from 'firebase/firestore';
import { announceMemberChange, touchesDirectory } from '../firebase/directory';
import { defaultMeetings } from '../data/meetingsData';
import { defaultTasksByProject } from '../data/tasksData';
import { generateId, isArchivedMember } from '../utils/helpers';
import { buildTelegramNotice, buildJoinNotice, buildNudgeText, describeChanges } from '../utils/telegramMessage';
import { findOwnMember } from '../utils/permissions';
import { computeSavePatch, isEmptyPatch, applyPatch, withoutUndefined, toUpdateArgs } from '../utils/savePatch';
import { toUsageWrite } from '../utils/usage';
import { chatKey, isChatMember, isUnread, CHAT_PAGE } from '../utils/chat';
import { kudosId as makeKudosId } from '../utils/kudos';

const DataContext = createContext();

const defaultDepts = [
  { id: 'dept-1', name: 'Executive', description: 'Student Union leadership and overall governance.' },
  { id: 'dept-2', name: 'Events', description: 'Organizes campus festivals, mixers, and cultural events.' },
  { id: 'dept-3', name: 'Marketing', description: 'Handles social media, design, and campus communications.' },
  { id: 'dept-4', name: 'Finance', description: 'Manages budgets, society grants, and financial planning.' },
  { id: 'dept-5', name: 'Welfare', description: 'Dedicated to student well-being, mental health, and support.' },
  { id: 'dept-6', name: 'Academic Affairs', description: 'Represents student voice in academic and faculty boards.' },
  { id: 'dept-7', name: 'General', description: 'General members and flexible volunteer pool.' }
];

// Local-storage helpers (module scope: stable identity, no component state).
const getLocal = (key, def) => {
  try {
    const purged = window.localStorage.getItem('su-storage-purged-v8');
    if (!purged) {
      window.localStorage.removeItem('su-members');
      window.localStorage.removeItem('su-projects');
      window.localStorage.removeItem('su-events');
      window.localStorage.removeItem('su-announcements');
      window.localStorage.removeItem('su-departments');
      window.localStorage.removeItem('su-event-types');
      window.localStorage.removeItem('su-applications');
      window.localStorage.removeItem('su-suggestions');
      window.localStorage.setItem('su-storage-purged-v8', 'true');
      return def;
    }
    const item = window.localStorage.getItem(key);
    if (item) {
      return JSON.parse(item);
    }
    return def;
  } catch {
    return def;
  }
};

const setLocal = (key, val) => {
  // In cloud mode the app never reads these back (state initializes empty and is
  // hydrated from Firestore), so persisting here is pointless AND would leak
  // member PII (email/phone/birthDate/telegram) into localStorage. Only cache in
  // the local/offline fallback mode where it is actually the source of truth.
  if (isFirebaseConfigured) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch (err) {
    console.warn('Error saving local:', err);
  }
};

// Remove any cached app data (including PII cached by a previous offline-mode
// session) from localStorage. Preserves the purge sentinel so the one-time
// migration in getLocal doesn't re-run.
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

// The targeted Telegram notice for a CRUD action is built by the pure, unit-
// tested helper in utils/telegramMessage. Kept out of this hub so the message
// copy has one home and can be dry-rendered/tested without React or Firebase.

export function DataProvider({ children }) {
  // Surface write failures (permission-denied, validation, quota) instead of
  // swallowing them: without this, a rejected setDoc left the optimistic local
  // update on screen as a fake "success" that silently reverted on next sync.
  const { notify } = useNotify();

  const [members, setMembers] = useState(() => {
    const loaded = isFirebaseConfigured ? [] : getLocal('su-members', []);
    return loaded.map(m => {
      const { year: _y, level: _l, bio: _b, ...cleanM } = m;
      return cleanM;
    });
  });
  const [projects, setProjects] = useState(() => {
    const loaded = isFirebaseConfigured ? [] : getLocal('su-projects', []);
    return loaded.map(p => ({ ...p, status: p.status === 'review' ? 'in-progress' : p.status }));
  });
  const [events, setEvents] = useState(() => isFirebaseConfigured ? [] : getLocal('su-events', []));
  const [announcements, setAnnouncements] = useState(() => isFirebaseConfigured ? [] : getLocal('su-announcements', []));
  const [departments, setDepartments] = useState(() => isFirebaseConfigured ? [] : getLocal('su-departments', defaultDepts));
  const [eventTypes, setEventTypes] = useState(() => isFirebaseConfigured ? [] : getLocal('su-event-types', []));
  const [applications, setApplications] = useState(() => isFirebaseConfigured ? [] : getLocal('su-applications', []));
  const [suggestions, setSuggestions] = useState(() => isFirebaseConfigured ? [] : getLocal('su-suggestions', []));
  const [meetings, setMeetings] = useState(() => isFirebaseConfigured ? [] : getLocal('su-meetings', defaultMeetings));
  const [directory, setDirectory] = useState(() => isFirebaseConfigured ? [] : getLocal('su-directory', []));
  const [settings, setSettings] = useState(() => isFirebaseConfigured ? {} : getLocal('su-settings', {
    registration: {
      cities: ['Tashkent', 'Samarkand', 'Bukhara', 'Namangan', 'Andijan', 'Fergana', 'Nukus', 'Khiva'],
      branches: ['Main Campus', 'North Campus', 'South Campus', 'City Center Campus', 'Online / Remote'],
      departments: ['Executive', 'Events', 'Marketing', 'Finance', 'Welfare', 'Academic Affairs', 'General']
    }
  }));
  
  const [error, setError] = useState(null);

  // True once every approved-only subscription has delivered its first snapshot,
  // i.e. the workspace actually has its data rather than rendering empty lists.
  // In local/offline mode there are no subscriptions, so it starts true.
  //
  // This replaced a `loading` flag that was declared useState(false) with no
  // setter — permanently false, and consumed by nothing. Anything that needs to
  // know whether the app has data should use this.
  const [dataReady, setDataReady] = useState(!isFirebaseConfigured);

  const [authState, setAuthState] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    const unsub = subscribeToAuthState((state) => {
      setAuthState(state);
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  const currentUser = useMemo(() => {
    // Only approved accounts count as "logged in" for the app. In cloud mode
    // approval comes from the custom claim; local dev mode has no claims.
    if (!authState || (isFirebaseConfigured && !authState.approved)) {
      return null;
    }
    // Strict priority (id, then uid field, then email for unbound legacy docs
    // only) — see findOwnMember for why an any-field match is unsafe here.
    const foundMember = findOwnMember(members, authState.uid, authState.email);
    // Admin UI state comes ONLY from the trusted auth claim (authState.isAdmin —
    // set from the `admin` custom claim in cloud mode, or by the local-dev
    // bootstrap in register). It is deliberately NOT derived from the member
    // document's role/isAdmin fields, which are editable and would otherwise let
    // a doc edit confer admin UI. (The rules already enforce the claim, so any
    // doc-derived "admin" was UI-only and misleading anyway.)
    return {
      id: authState.uid,
      uid: authState.uid,
      email: authState.email,
      ...foundMember,
      isAdmin: authState.isAdmin === true,
    };
  }, [authState, members]);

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

    const payload = {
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
    };

    if (!isFirebaseConfigured) {
      const isMasterAdmin = Boolean(payload.email.toLowerCase() === 'admin@su.edu' || payload.username.toLowerCase() === 'admin');
      if (isMasterAdmin) {
        const adminMember = { ...payload, id: generateId('member'), role: 'Admin', isAdmin: true };
        saveItem('members', adminMember, setMembers);
        setAuthState({ uid: adminMember.id, email: adminMember.email, displayName: adminMember.name, isAdmin: true });
        return { user: adminMember, status: 'active' };
      } else {
        const appDoc = { ...payload, id: generateId('app'), status: 'pending', date: new Date().toISOString().split('T')[0] };
        saveItem('applications', appDoc, setApplications);
        return { user: appDoc, status: 'pending', message: 'Your registration has been submitted to the Applications queue for review.' };
      }
    }

    const res = await registerAccount(payload);
    return res;
    // Stable helpers (state setters, module-level generateId, saveItem) — intentionally run-once identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const logout = useCallback(async () => {
    await logoutAccount();
    setAuthState(null);
    clearLocalData();
  }, []);

  // Sync to localStorage when in fallback mode
  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLocal('su-members', members);
    }
  }, [members]);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLocal('su-projects', projects);
    }
  }, [projects]);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLocal('su-events', events);
    }
  }, [events]);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLocal('su-announcements', announcements);
    }
  }, [announcements]);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLocal('su-departments', departments);
    }
  }, [departments]);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLocal('su-event-types', eventTypes);
    }
  }, [eventTypes]);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLocal('su-applications', applications);
    }
  }, [applications]);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLocal('su-suggestions', suggestions);
    }
  }, [suggestions]);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLocal('su-meetings', meetings);
    }
  }, [meetings]);

  // Firebase Firestore real-time subscriptions
  useEffect(() => {
    if (!isFirebaseConfigured || !db) {
      return;
    }

    // Public, non-sensitive directory (mirrored from members by a Cloud
    // Function). Used by the logged-out registration page. The full `members`
    // collection is subscribed separately, only when authenticated.
    const unsubDirectory = onSnapshot(collection(db, 'directory'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setDirectory(list);
      setLocal('su-directory', list);
    }, (err) => {
      console.error('Firestore subscription error (directory):', err);
    });

    const unsubDepartments = onSnapshot(collection(db, 'departments'), (snap) => {
      // Reflect Firestore exactly — an empty collection stays empty. (We no
      // longer inject default departments when empty; that made deliberately
      // removed departments reappear as un-deletable phantoms.)
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setDepartments(list);
      setLocal('su-departments', list);
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (departments):', err);
    });

    const unsubSettings = onSnapshot(collection(db, 'settings'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      // No built-in fallback: cities / branches / departments come only from
      // Settings (settings/registration). Without it, the dropdowns are empty.
      const map = list.reduce((acc, curr) => ({ ...acc, [curr.id]: curr }), {});
      setSettings(map);
      setLocal('su-settings', map);
    }, (err) => {
      console.error('Firestore subscription error (settings):', err);
    });

    return () => {
      unsubDirectory();
      unsubDepartments();
      unsubSettings();
    };
  }, []);

  // Member PII plus the internal collections (projects, meetings, events,
  // announcements, event types) are readable only by approved accounts, so
  // subscribe to them only once the user is approved. This also avoids
  // permission-denied noise for logged-out visitors.
  useEffect(() => {
    // Local/offline mode never subscribes to anything, so dataReady stays at its
    // initial true. Bailing out BEFORE the reset below matters: folding this into
    // one guard reset the flag to false on mount in offline mode and left it
    // there, permanently blocking everything gated on it.
    if (!isFirebaseConfigured || !db) return;

    if (!authState?.approved) {
      // Signing out (or losing approval) tears these subscriptions down, so the
      // next session must wait for its own data rather than inheriting this
      // one's "ready".
      setDataReady(false);
      return;
    }

    // Flip dataReady once every one of these has reported in. Errors count as
    // "reported": a single permission-denied collection would otherwise leave
    // the flag false forever and permanently gate anything waiting on it.
    const pending = new Set(['members', 'projects', 'events', 'announcements', 'eventTypes', 'meetings']);
    const arrived = (name) => {
      if (!pending.delete(name)) return;   // only the FIRST snapshot counts
      if (pending.size === 0) setDataReady(true);
    };

    const unsubMembers = onSnapshot(collection(db, 'members'), (snap) => {
      const list = snap.docs.map((d) => {
        const { year: _y, level: _l, bio: _b, ...cleanM } = d.data();
        return { ...cleanM, id: d.id };
      });
      setMembers(list);
      setLocal('su-members', list);
      arrived('members');
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (members):', err);
      arrived('members');
    });

    const unsubProjects = onSnapshot(collection(db, 'projects'), (snap) => {
      const list = snap.docs.map((d) => {
        const data = d.data();
        return { ...data, status: data.status === 'review' ? 'in-progress' : data.status, id: d.id };
      });
      setProjects(list);
      setLocal('su-projects', list);
      arrived('projects');
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (projects):', err);
      arrived('projects');
    });

    const unsubEvents = onSnapshot(collection(db, 'events'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setEvents(list);
      setLocal('su-events', list);
      arrived('events');
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (events):', err);
      arrived('events');
    });

    const unsubAnnouncements = onSnapshot(collection(db, 'announcements'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setAnnouncements(list);
      setLocal('su-announcements', list);
      arrived('announcements');
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (announcements):', err);
      arrived('announcements');
    });

    const unsubEventTypes = onSnapshot(collection(db, 'eventTypes'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setEventTypes(list);
      setLocal('su-event-types', list);
      arrived('eventTypes');
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (eventTypes):', err);
      arrived('eventTypes');
    });

    const unsubMeetings = onSnapshot(collection(db, 'meetings'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setMeetings(list);
      setLocal('su-meetings', list);
      arrived('meetings');
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (meetings):', err);
      arrived('meetings');
    });

    return () => {
      unsubMembers();
      unsubProjects();
      unsubEvents();
      unsubAnnouncements();
      unsubEventTypes();
      unsubMeetings();
    };
  }, [authState?.approved]);

  // Applications are admin-only reads (see firestore.rules). Subscribe only for
  // admins so regular/logged-out users don't trigger permission-denied errors.
  useEffect(() => {
    // Local mode: localStorage is the source of truth — clearing here wiped every
    // application (including ones just registered locally) on first render.
    if (!isFirebaseConfigured) return;
    if (!db || !currentUser?.isAdmin) {
      setApplications((prev) => (prev.length ? [] : prev));
      return;
    }
    const unsub = onSnapshot(collection(db, 'applications'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setApplications(list);
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (applications):', err);
    });
    return () => unsub();
  }, [currentUser?.isAdmin]);

  // Suggestions: admins read the whole queue; a regular member reads (and can
  // track) only their own submissions. The client query is constrained to
  // author == uid so it satisfies the matching firestore.rules read condition.
  // currentUser is non-null only for approved accounts, so visitors stay quiet.
  useEffect(() => {
    if (!isFirebaseConfigured || !db || !currentUser) {
      setSuggestions((prev) => (prev.length ? [] : prev));
      return;
    }
    const ref = currentUser.isAdmin
      ? collection(db, 'suggestions')
      : query(collection(db, 'suggestions'), where('author', '==', currentUser.id));
    const unsub = onSnapshot(ref, (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setSuggestions(list);
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (suggestions):', err);
    });
    return () => unsub();
    // Intentionally granular: re-subscribe only when the user's id/role changes, not on every currentUser identity change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.isAdmin, currentUser?.id]);

  // ----- CRUD HELPERS -----
  // All handlers use functional state updates and stable setters, so they are
  // wrapped in useCallback([]) to keep a stable identity across renders. This
  // lets the context value memo below change only when actual data changes.
  // The live collections, readable from inside the stable (useCallback([]))
  // handlers below without re-creating them on every data change. saveItem
  // diffs against these to decide what a save actually changed.
  const liveRef = useRef({});
  liveRef.current = { members, projects, events, announcements, departments, eventTypes, applications, suggestions, meetings };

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
  const saveItem = useCallback(async (colName, item, localSetter, opts = {}) => {
    if (!isFirebaseConfigured || !db) {
      // Local/offline mode: localStorage is the source of truth; whole-item replace.
      const clean = withoutUndefined(item);
      localSetter((prev) => {
        const exists = prev.some((i) => i.id === clean.id);
        const updated = exists ? prev.map((i) => (i.id === clean.id ? clean : i)) : [...prev, clean];
        setLocal(`su-${colName}`, updated);
        return updated;
      });
      return;
    }

    const live = (liveRef.current[colName] || []).find((i) => i && i.id === item.id);
    const isCreate = !live && !opts.base;
    const patch = isCreate
      ? { set: withoutUndefined(item), remove: [] }
      : computeSavePatch(opts.base || live, item, { deleteOmitted: !!opts.base });
    if (!isCreate && isEmptyPatch(patch)) return;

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
      return;
    }
    if (colName === 'members' && touchesDirectory(live, optimistic)) announceMemberChange([item.id]);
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
  }, [notify]);

  const deleteItem = useCallback(async (colName, itemOrId, localSetter) => {
    const id = typeof itemOrId === 'object' ? itemOrId.id : itemOrId;
    localSetter((prev) => {
      const updated = prev.filter((i) => i.id !== id);
      setLocal(`su-${colName}`, updated);
      return updated;
    });
    if (isFirebaseConfigured && db) {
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
      }
      if (typeof itemOrId === 'object') {
        const notice = buildTelegramNotice(colName, itemOrId, 'deleted');
        // On delete the doc is gone, so the function can't re-verify participants;
        // a non-admin's targeted recipients fall back to admins-only (still fine).
        if (notice) notifyTelegram({ ...notice, context: { col: colName, id: String(itemOrId.id), action: 'deleted', title: String(itemOrId.title || itemOrId.name || '').slice(0, 200) } });
      }
    }
  }, [notify]);

  const saveMember = useCallback((m, opts) => saveItem('members', m, setMembers, opts), [saveItem]);

  // Deleting a member must revoke their access, not just drop the doc: the rules
  // read a MISSING member doc as "not archived", so a doc-only delete would leave
  // their live `approved` claim working forever. The Cloud Function revokes first
  // and deletes second; firestore.rules forbid client deletes outright.
  const deleteMember = useCallback(async (m) => {
    if (isFirebaseConfigured && db) {
      try {
        await deleteMemberAccount(String(m.id || m.uid));
      } catch (err) {
        notify(err?.message || 'Could not delete the member.', 'error');
        return false;
      }
      // The snapshot listener will drop it too; this just avoids the round-trip.
      setMembers((prev) => prev.filter((i) => i.id !== m.id));
      return true;
    }
    deleteItem('members', m, setMembers);
    return true;
  }, [deleteItem, notify]);

  // Archive / restore a member. In cloud mode these go through admin-only Cloud
  // Functions so archiving also revokes the member's claims + refresh tokens
  // (real offboarding) and maintains the public directory. Local mode falls back
  // to a doc-only status flip.
  const archiveMember = useCallback(async (m) => {
    if (isFirebaseConfigured && db) {
      try {
        await archiveMemberAccount(String(m.id || m.uid));
      } catch (err) {
        notify(err?.message || 'Could not archive the member.', 'error');
      }
      return;
    }
    saveItem('members', { ...m, status: 'archived', archivedAt: new Date().toISOString() }, setMembers, { silent: true });
  }, [saveItem, notify]);

  const restoreMember = useCallback(async (m) => {
    if (isFirebaseConfigured && db) {
      try {
        await restoreMemberAccount(String(m.id || m.uid));
      } catch (err) {
        notify(err?.message || 'Could not restore the member.', 'error');
      }
      return;
    }
    const { archivedAt: _archivedAt, ...rest } = m;
    saveItem('members', { ...rest, status: 'active' }, setMembers, { silent: true });
  }, [saveItem, notify]);

  // Promote a member to admin. Goes through the admin-only promoteToAdmin Cloud
  // Function because the `admin` custom CLAIM is the only thing rules and the UI
  // trust; the member doc's isAdmin is just the mirror the function updates
  // alongside it. Writing that field from here would grant nothing and mislead.
  // This is the only in-app way back to admin after restoreMember, which
  // deliberately re-grants `approved` but never `admin`.
  const promoteToAdmin = useCallback(async (m) => {
    if (isFirebaseConfigured && db) {
      try {
        await promoteMemberToAdmin(String(m.id || m.uid));
        notify(`${m.name || 'The member'} is now an administrator.`, 'success');
      } catch (err) {
        notify(err?.message || 'Could not promote the member.', 'error');
      }
      return;
    }
    // Local/offline mode has no Cloud Function and no claims, so mirror the
    // doc-only flip archive/restore fall back to — enough to exercise the UI.
    saveItem('members', { ...m, isAdmin: true }, setMembers, { silent: true });
  }, [saveItem, notify]);

  // Is the signed-in admin the OWNER (the one account that may add / remove
  // admins — OWNER_UIDS on the server)? Asked once per session; only hides or
  // shows buttons — the functions decide (requireOwner).
  const [ownerInfo, setOwnerInfo] = useState({ isOwner: false, ownerConfigured: false });
  useEffect(() => {
    if (!isFirebaseConfigured || !authState?.isAdmin) { setOwnerInfo({ isOwner: false, ownerConfigured: false }); return; }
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
    const uid = currentUser?.uid || currentUser?.id;
    if (!uid || !item?.id) return false;
    const toggled = (list) => {
      const rest = (Array.isArray(list) ? list : []).filter((x) => x !== uid);
      return include ? [...rest, uid] : rest;
    };
    if (!isFirebaseConfigured || !db) {
      saveItem(colName, { ...item, [field]: toggled(item[field]) }, localSetter, { silent: true });
      return true;
    }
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
  }, [currentUser?.uid, currentUser?.id, notify, saveItem]);

  // Join a running project. Its people (lead + assignees) get a Telegram note.
  const joinProject = useCallback(async (p) => {
    const ok = await setSelfIn('projects', p, 'assignedMembers', true, setProjects);
    if (ok && isFirebaseConfigured) {
      const notice = buildJoinNotice(p, currentUser?.name || 'A member');
      notifyTelegram({ ...notice, context: { col: 'projects', id: String(p.id) } });
    }
    return ok;
  }, [setSelfIn, currentUser?.name]);
  const leaveProject = useCallback((p) => setSelfIn('projects', p, 'assignedMembers', false, setProjects), [setSelfIn]);

  // Project resources: links (Drive folders, posters, budgets…) kept on the
  // project as resources[] = { id, title, url, addedBy, addedAt }. Added and
  // removed with arrayUnion / arrayRemove so two people adding at once never
  // overwrite each other. Who may edit is the project's update rule (its people
  // + admins).
  const changeResources = useCallback(async (project, add, remove) => {
    if (!project?.id) return false;
    const apply = (list) => {
      const rest = (Array.isArray(list) ? list : []).filter((r) => !remove || r.id !== remove.id);
      return add ? [...rest, add] : rest;
    };
    if (!isFirebaseConfigured || !db) {
      setProjects((prev) => prev.map((p) => (p.id === project.id ? { ...p, resources: apply(p.resources) } : p)));
      return true;
    }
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
    addedBy: String(currentUser?.id || ''), addedAt: new Date().toISOString(),
  }), [changeResources, currentUser?.id]);
  const removeProjectResource = useCallback((project, resource) => changeResources(project, null, resource), [changeResources]);

  const saveEvent = useCallback((e, opts) => saveItem('events', e, setEvents, opts), [saveItem]);
  // "I'm going" toggle (event.going). No Telegram notice — an RSVP is a count,
  // not news; organizers see it on the event.
  // The SU group's post of the event shows "N going", so it's refreshed.
  const setGoing = useCallback(async (e, going) => {
    const ok = await setSelfIn('events', e, 'going', going, setEvents);
    if (ok) announceRsvp(String(e.id));
    return ok;
  }, [setSelfIn]);
  const deleteEvent = useCallback((e) => deleteItem('events', e, setEvents), [deleteItem]);

  const saveAnnouncement = useCallback((a, opts) => saveItem('announcements', a, setAnnouncements, opts), [saveItem]);
  const deleteAnnouncement = useCallback((a) => deleteItem('announcements', a, setAnnouncements), [deleteItem]);

  const saveDepartment = useCallback((d) => saveItem('departments', d, setDepartments), [saveItem]);
  const deleteDepartment = useCallback((d) => deleteItem('departments', d, setDepartments), [deleteItem]);

  const saveEventType = useCallback((et) => saveItem('eventTypes', et, setEventTypes), [saveItem]);
  const deleteEventType = useCallback((et) => deleteItem('eventTypes', et, setEventTypes), [deleteItem]);

  const saveApplication = useCallback((app) => saveItem('applications', app, setApplications), [saveItem]);
  const deleteApplication = useCallback((app) => deleteItem('applications', app, setApplications), [deleteItem]);

  const saveSuggestion = useCallback((sug) => saveItem('suggestions', sug, setSuggestions), [saveItem]);
  const deleteSuggestion = useCallback((sug) => deleteItem('suggestions', sug, setSuggestions), [deleteItem]);

  const saveMeeting = useCallback((m, opts) => saveItem('meetings', m, setMeetings, opts), [saveItem]);

  const saveSetting = useCallback(async (docId, data) => {
    if (!isFirebaseConfigured || !db) {
      setSettings(prev => {
        const updated = { ...prev, [docId]: { ...(prev[docId] || {}), ...data } };
        setLocal('su-settings', updated);
        return updated;
      });
      return;
    }
    try {
      await setDoc(doc(db, 'settings', docId), data, { merge: true });
    } catch (err) {
      console.error('Error saving setting:', err);
      throw err;
    }
  }, []);
  const deleteMeeting = useCallback((m) => deleteItem('meetings', m, setMeetings), [deleteItem]);

  // Keep settings.registration.departments (used by the public registration
  // dropdowns) in sync with the departments collection. Only admins may write
  // settings (firestore.rules), so gate on admin — otherwise regular and
  // logged-out visitors hit permission-denied + an unhandled promise rejection.
  // saveSetting updates the settings state itself, so no in-place setState here.
  useEffect(() => {
    if (!currentUser?.isAdmin) return;
    if (!departments || departments.length === 0) return;
    const deptNames = departments.map(d => d.name).filter(Boolean);
    const currentReg = settings.registration || {};
    if (JSON.stringify(currentReg.departments) !== JSON.stringify(deptNames)) {
      saveSetting('registration', { departments: deptNames }).catch((err) => {
        console.warn('Failed to sync departments into settings:', err);
      });
    }
  }, [departments, settings, currentUser?.isAdmin, saveSetting]);

  const subscribeTasks = useCallback((projectId, callback) => {
    if (isFirebaseConfigured && db) {
      return onSnapshot(collection(db, 'projects', String(projectId), 'tasks'), (snap) => {
        const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
        callback(list.sort((a, b) => (a.order || 0) - (b.order || 0)));
      }, (err) => {
        console.error(`Error subscribing to tasks for ${projectId}:`, err);
        callback([]);
      });
    } else {
      const localTasks = getLocal(`su-tasks-${projectId}`, defaultTasksByProject[projectId] || []);
      callback(localTasks.sort((a, b) => (a.order || 0) - (b.order || 0)));
      return () => {};
    }
  }, []);

  /* ---------------- Chat (projects/{id}/messages, events/{id}/messages) ----------------
     Who can read/post is enforced by canUseChat() in firestore.rules; the UI
     gates on isChatMember() (utils/chat.js), which mirrors it. Unread badges
     come from chatMeta/{kind}_{id} (stamped by the onChatMessage function)
     compared with notificationState/{uid}.chatSeen. Local mode keeps messages
     in memory only. */
  const localChat = useRef({ msgs: {}, listeners: {} });
  const [chatMeta, setChatMeta] = useState({});
  const [chatSeen, setChatSeen] = useState({});

  // The newest `count` messages (the chat pages back with "Load earlier messages").
  const subscribeChat = useCallback((kind, id, callback, count = CHAT_PAGE) => {
    const key = chatKey(kind, id);
    if (isFirebaseConfigured && db) {
      const q = query(collection(db, kind, String(id), 'messages'), orderBy('createdAt', 'asc'), limitToLast(count));
      return onSnapshot(q, (snap) => {
        callback(snap.docs.map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' });
          return { ...data, id: d.id, createdAt: data.createdAt?.toMillis?.() ?? Date.now(), pending: d.metadata.hasPendingWrites };
        }));
      }, (err) => {
        console.warn(`chat subscription failed for ${key}:`, err.message);
        callback(null, err);
      });
    }
    const store = localChat.current;
    (store.listeners[key] ||= new Set()).add(callback);
    callback(store.msgs[key] || []);
    return () => store.listeners[key]?.delete(callback);
  }, []);

  const sendChatMessage = useCallback(async (kind, id, { text = '', photo = '', mentions = [], poll = null }) => {
    if (!currentUser?.id) throw new Error('Sign in to chat.');
    const message = {
      author: String(currentUser.id),
      authorName: String(currentUser.name || currentUser.email || 'Member').slice(0, 100),
      text: String(text).trim(),
      photo: photo || '',
      mentions: Array.isArray(mentions) ? mentions.slice(0, 20) : [],
      // Optional poll: { question, options[2..6] } — votes live in .../votes/{uid}.
      ...(poll ? { poll: { question: String(poll.question).trim(), options: poll.options.map((o) => String(o).trim()) } } : {}),
    };
    if (isFirebaseConfigured && db) {
      const ref = await addDoc(collection(db, kind, String(id), 'messages'), { ...message, createdAt: serverTimestamp() });
      announceChatMessage(kind, String(id), ref.id);
      return;
    }
    const key = chatKey(kind, id);
    const store = localChat.current;
    const now = Date.now();
    store.msgs[key] = [...(store.msgs[key] || []), { ...message, id: generateId('msg'), createdAt: now }];
    store.listeners[key]?.forEach((cb) => cb(store.msgs[key]));
    setChatMeta((m) => ({ ...m, [key]: { lastAt: now, lastBy: message.author, count: store.msgs[key].length } }));
  }, [currentUser]);

  // Poll votes: projects|events/{id}/messages/{msgId}/votes/{uid} = { option, at }.
  const localVotes = useRef({ votes: {}, listeners: {} });
  const subscribeVotes = useCallback((kind, id, msgId, callback) => {
    if (isFirebaseConfigured && db) {
      return onSnapshot(collection(db, kind, String(id), 'messages', String(msgId), 'votes'),
        (snap) => callback(snap.docs.map((d) => ({ uid: d.id, option: d.data().option }))),
        (err) => { console.warn('votes subscription failed:', err.message); callback([]); });
    }
    const key = `${kind}/${id}/${msgId}`;
    const store = localVotes.current;
    (store.listeners[key] ||= new Set()).add(callback);
    callback(Object.entries(store.votes[key] || {}).map(([uid, option]) => ({ uid, option })));
    return () => store.listeners[key]?.delete(callback);
  }, []);

  /** Vote for option index, or take your vote back with null. */
  const castVote = useCallback(async (kind, id, msgId, option) => {
    const uid = currentUser?.id;
    if (!uid) return;
    if (isFirebaseConfigured && db) {
      const ref = doc(db, kind, String(id), 'messages', String(msgId), 'votes', String(uid));
      if (option == null) await deleteDoc(ref);
      else await setDoc(ref, { option, at: serverTimestamp() });
      return;
    }
    const key = `${kind}/${id}/${msgId}`;
    const store = localVotes.current;
    const votes = { ...(store.votes[key] || {}) };
    if (option == null) delete votes[uid]; else votes[uid] = option;
    store.votes[key] = votes;
    store.listeners[key]?.forEach((cb) => cb(Object.entries(votes).map(([u, o]) => ({ uid: u, option: o }))));
  }, [currentUser?.id]);

  const deleteChatMessage = useCallback(async (kind, id, msgId) => {
    if (isFirebaseConfigured && db) {
      await deleteDoc(doc(db, kind, String(id), 'messages', String(msgId)));
      return;
    }
    const key = chatKey(kind, id);
    const store = localChat.current;
    store.msgs[key] = (store.msgs[key] || []).filter((m) => m.id !== msgId);
    store.listeners[key]?.forEach((cb) => cb(store.msgs[key]));
  }, []);

  // Unread state: chatMeta (all chats' last-message stamps; no text) and this
  // member's own seen-times.
  useEffect(() => {
    if (!isFirebaseConfigured || !db || !authState?.approved || !authState?.uid) return undefined;
    const unsubMeta = onSnapshot(collection(db, 'chatMeta'), (snap) => {
      const next = {};
      snap.docs.forEach((d) => { next[d.id] = d.data(); });
      setChatMeta(next);
    }, (err) => console.warn('chatMeta subscription failed:', err.message));
    const unsubSeen = onSnapshot(doc(db, 'notificationState', String(authState.uid)), (snap) => {
      setChatSeen((snap.exists() && snap.data().chatSeen) || {});
    }, (err) => console.warn('chatSeen subscription failed:', err.message));
    return () => { unsubMeta(); unsubSeen(); };
  }, [authState?.approved, authState?.uid]);

  const markChatSeen = useCallback((kind, id) => {
    const uid = currentUser?.id;
    if (!uid) return;
    const key = chatKey(kind, id);
    const now = Date.now();
    setChatSeen((s) => ({ ...s, [key]: now }));
    if (isFirebaseConfigured && db) {
      setDoc(doc(db, 'notificationState', String(uid)), { chatSeen: { [key]: now } }, { merge: true })
        .catch((err) => console.warn('markChatSeen failed:', err.message));
    }
  }, [currentUser?.id]);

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
      if (chatMeta[key] && isChatMember(kind, item, me) && isUnread(chatMeta[key], chatSeen[key], currentUser.id)) out[key] = true;
    });
    scan('projects', projects);
    scan('events', events);
    return out;
  }, [currentUser, projects, events, chatMeta, chatSeen]);

  /* ---------------- Meeting action items (actions/{id}) ----------------
     { meetingId, meetingTitle, text, assignee, dueDate, done, doneAt,
       createdBy, createdAt, projectId?, taskId? } — see firestore.rules. The
     server stamps dueReminderSentAt when it sends the "due tomorrow" ping; the
     app clears it when the due date or assignee changes. Local mode: memory. */
  const localActions = useRef({ list: [], listeners: new Set() });
  const emitLocalActions = () => localActions.current.listeners.forEach((fn) => fn(localActions.current.list));
  const subscribeActions = useCallback((field, value, callback) => {
    if (!value) { callback([]); return () => {}; }
    if (isFirebaseConfigured && db) {
      return onSnapshot(query(collection(db, 'actions'), where(field, '==', String(value))),
        (snap) => callback(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
        (err) => { console.warn('actions subscription failed:', err.message); callback([]); });
    }
    const fn = (list) => callback(list.filter((a) => a[field] === value));
    localActions.current.listeners.add(fn);
    fn(localActions.current.list);
    return () => localActions.current.listeners.delete(fn);
  }, []);
  const subscribeMeetingActions = useCallback((meetingId, cb) => subscribeActions('meetingId', meetingId, cb), [subscribeActions]);
  const subscribeMyActions = useCallback((uid, cb) => subscribeActions('assignee', uid, cb), [subscribeActions]);

  /** Create (no id) or update an action item. Returns its id. */
  const saveAction = useCallback(async (action) => {
    const isNew = !action.id;
    const id = action.id || generateId('act');
    const fields = {
      meetingId: String(action.meetingId), meetingTitle: String(action.meetingTitle || '').slice(0, 200),
      text: String(action.text || '').trim().slice(0, 500), assignee: String(action.assignee || ''),
      dueDate: action.dueDate || '', done: !!action.done,
    };
    if (isFirebaseConfigured && db) {
      if (isNew) {
        await setDoc(doc(db, 'actions', id), { ...fields, createdBy: String(currentUser?.id || ''), createdAt: new Date().toISOString() });
        if (fields.assignee && fields.assignee !== String(currentUser?.id || '')) announceAction(id);
      } else {
        const prev = action.prev || {};
        const reset = prev.dueDate !== fields.dueDate || prev.assignee !== fields.assignee;
        await updateDoc(doc(db, 'actions', id), { ...fields, ...(reset ? { dueReminderSentAt: deleteField() } : {}) });
      }
      return id;
    }
    const store = localActions.current;
    store.list = isNew
      ? [...store.list, { ...fields, id, createdBy: String(currentUser?.id || ''), createdAt: new Date().toISOString() }]
      : store.list.map((a) => (a.id === id ? { ...a, ...fields } : a));
    emitLocalActions();
    return id;
  }, [currentUser?.id]);

  /** Tick / untick — the assignee may do this even if they can't edit the item. */
  const setActionDone = useCallback(async (action, done) => {
    const patch = { done: !!done, doneAt: done ? new Date().toISOString() : '' };
    if (isFirebaseConfigured && db) { await updateDoc(doc(db, 'actions', String(action.id)), patch); return; }
    localActions.current.list = localActions.current.list.map((a) => (a.id === action.id ? { ...a, ...patch } : a));
    emitLocalActions();
  }, []);

  const deleteAction = useCallback(async (action) => {
    if (isFirebaseConfigured && db) { await deleteDoc(doc(db, 'actions', String(action.id))); return; }
    localActions.current.list = localActions.current.list.filter((a) => a.id !== action.id);
    emitLocalActions();
  }, []);


  /* ---------------- Project templates (templates/{id}) ---------------- */
  const [templates, setTemplates] = useState([]);
  useEffect(() => {
    if (!isFirebaseConfigured || !db || !authState?.approved) return undefined;
    return onSnapshot(collection(db, 'templates'), (snap) => {
      setTemplates(snap.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => String(a.name).localeCompare(String(b.name))));
    }, (err) => console.warn('templates subscription failed:', err.message));
  }, [authState?.approved]);

  /** Admin: save a template ({ name, description, tasks }); returns its id. */
  const saveTemplate = useCallback(async (template) => {
    const id = template.id || generateId('tpl');
    const data = {
      id, name: template.name, description: template.description || '', tasks: template.tasks || [],
      createdBy: String(currentUser?.id || ''), createdAt: template.createdAt || new Date().toISOString(),
      ...(template.sourceProjectId ? { sourceProjectId: String(template.sourceProjectId) } : {}),
    };
    if (isFirebaseConfigured && db) await setDoc(doc(db, 'templates', id), data);
    else setTemplates((list) => [...list.filter((t) => t.id !== id), data]);
    return id;
  }, [currentUser?.id]);

  const deleteTemplate = useCallback(async (template) => {
    if (isFirebaseConfigured && db) await deleteDoc(doc(db, 'templates', String(template.id)));
    else setTemplates((list) => list.filter((t) => t.id !== template.id));
  }, []);

  /* ---------------- Kudos (kudos/{from_to_kind_item}) ----------------
     All kudos, newest first, live — they're small and shown on profiles,
     department pages and the term summary. Local mode keeps them in memory. */
  const [kudos, setKudos] = useState([]);
  useEffect(() => {
    if (!isFirebaseConfigured || !db || !authState?.approved) return undefined;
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
    if (!currentUser?.id) throw new Error('Sign in first.');
    const from = String(currentUser.id);
    const id = makeKudosId(from, String(to), kind, String(itemId));
    const data = {
      from,
      fromName: String(currentUser.name || currentUser.email || 'A teammate').slice(0, 100),
      to: String(to), kind, itemId: String(itemId),
      itemTitle: String(itemTitle || '').slice(0, 120),
      message: String(message || '').trim().slice(0, 280),
    };
    if (isFirebaseConfigured && db) {
      // Create-only: the rules refuse an update, so a repeat thanks fails
      // (permission-denied) instead of silently overwriting the first.
      await setDoc(doc(db, 'kudos', id), { ...data, createdAt: serverTimestamp() });
      announceKudos(id);
      return id;
    }
    if (kudos.some((k) => k.id === id)) throw Object.assign(new Error('Already thanked.'), { code: 'permission-denied' });
    setKudos((list) => [{ ...data, id, createdAt: Date.now() }, ...list]);
    return id;
  }, [currentUser, kudos]);

  const deleteKudos = useCallback(async (id) => {
    if (isFirebaseConfigured && db) { await deleteDoc(doc(db, 'kudos', String(id))); return; }
    setKudos((list) => list.filter((k) => k.id !== id));
  }, []);

  // Task saves are field-level patches too (see saveItem). With opts.base —
  // the task as the caller last saw it (an edit form's copy, or the card being
  // dragged) — only fields that differ from it are written, so a drag or an
  // edit can't revert what someone else changed meanwhile. A field merely
  // missing from `task` is left alone (the edit form doesn't carry every field,
  // e.g. the reminder stamp); `field: undefined` deletes it. No base = create.
  const saveTask = useCallback(async (projectId, task, opts = {}) => {
    if (isFirebaseConfigured && db) {
      const docRef = doc(db, 'projects', String(projectId), 'tasks', String(task.id));
      if (opts.base) {
        const patch = computeSavePatch(opts.base, task);
        if (isEmptyPatch(patch)) return;
        await updateDoc(docRef, ...toUpdateArgs(patch, { FieldPath, deleteField }));
      } else {
        await setDoc(docRef, withoutUndefined(task));
      }
    } else {
      task = withoutUndefined(task);
      const currentTasks = getLocal(`su-tasks-${projectId}`, defaultTasksByProject[projectId] || []);
      const index = currentTasks.findIndex(t => t.id === task.id);
      let nextTasks;
      if (index > -1) {
        nextTasks = [...currentTasks];
        nextTasks[index] = task;
      } else {
        nextTasks = [task, ...currentTasks];
      }
      setLocal(`su-tasks-${projectId}`, nextTasks);
    }
  }, []);

  /** Turn an action item into a task on a project's board (and remember the link). */
  const sendActionToProject = useCallback(async (action, project) => {
    const taskId = generateId('task');
    await saveTask(project.id, {
      id: taskId, title: action.text,
      description: action.meetingTitle ? `From the meeting “${action.meetingTitle}”.` : '',
      status: 'todo', assignedTo: action.assignee || '', order: Date.now(), createdAt: new Date().toISOString(),
      ...(action.dueDate ? { dueDate: action.dueDate } : {}),
    });
    const link = { projectId: String(project.id), taskId };
    if (isFirebaseConfigured && db) await updateDoc(doc(db, 'actions', String(action.id)), link);
    else {
      localActions.current.list = localActions.current.list.map((a) => (a.id === action.id ? { ...a, ...link } : a));
      emitLocalActions();
    }
    return taskId;
  }, [saveTask]);

  const deleteTask = useCallback(async (projectId, taskId) => {
    if (isFirebaseConfigured && db) {
      const docRef = doc(db, 'projects', String(projectId), 'tasks', String(taskId));
      await deleteDoc(docRef);
    } else {
      const currentTasks = getLocal(`su-tasks-${projectId}`, defaultTasksByProject[projectId] || []);
      const nextTasks = currentTasks.filter(t => t.id !== taskId);
      setLocal(`su-tasks-${projectId}`, nextTasks);
    }
  }, []);

  // Every task assigned to `uid` across all projects (for the "My Work" view).
  // Uses a collection-group query, so it needs the collection-group `tasks`
  // rule + the assignedTo index (see firestore.rules / firestore.indexes.json).
  // Fails safe: if the index is still building or rules deny, returns [].
  const subscribeMyTasks = useCallback((uid, callback) => {
    if (!uid || !isFirebaseConfigured || !db) { callback([]); return () => {}; }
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

  // Announcement read receipts: each member writes a doc keyed by their uid into
  // the announcement's `reads` subcollection when they view it.
  const markAnnouncementRead = useCallback(async (announcementId, uid) => {
    if (!announcementId || !uid || !isFirebaseConfigured || !db) return;
    try {
      await setDoc(
        doc(db, 'announcements', String(announcementId), 'reads', String(uid)),
        { uid: String(uid), readAt: new Date().toISOString() },
        { merge: true },
      );
    } catch (err) {
      console.warn('markAnnouncementRead failed:', err.message);
    }
  }, []);

  // Live list of member uids who have read a given announcement (admin "seen by").
  const subscribeAnnouncementReads = useCallback((announcementId, callback) => {
    if (!announcementId || !isFirebaseConfigured || !db) { callback([]); return () => {}; }
    return onSnapshot(
      collection(db, 'announcements', String(announcementId), 'reads'),
      (snap) => callback(snap.docs.map((d) => d.id)),
      (err) => { console.warn('announcement reads subscription failed:', err.message); callback([]); },
    );
  }, []);

  // Per-user notification read/cleared state, stored in Firestore so the bell is
  // consistent across a member's devices (it used to be localStorage-only, i.e.
  // per-device). State is append-only in practice — you never "un-read" a
  // notification — so consumers union incoming ids rather than replace.
  const subscribeNotificationState = useCallback((uid, callback) => {
    if (!uid || !isFirebaseConfigured || !db) { callback(null); return () => {}; }
    return onSnapshot(doc(db, 'notificationState', String(uid)), (snap) => {
      callback(snap.exists() ? snap.data() : { readIds: [], clearedIds: [] });
    }, (err) => { console.warn('notificationState subscription failed:', err.message); callback(null); });
  }, []);

  const saveNotificationState = useCallback(async (uid, data) => {
    if (!uid || !isFirebaseConfigured || !db) return;
    try {
      // merge so writing just { readIds } leaves clearedIds intact and vice-versa.
      await setDoc(doc(db, 'notificationState', String(uid)), data, { merge: true });
    } catch (err) {
      console.warn('saveNotificationState failed:', err.message);
    }
  }, []);

  // Website usage (see utils/usage.js): add one day's batch to the member's own
  // usage/{uid}_{date} doc. Increments, so several tabs/devices add up. Cloud
  // mode only — local mode has nobody to measure. Best-effort: a failed write
  // just loses a few minutes of stats, never bothers the member.
  const recordUsage = useCallback(async (uid, date, day) => {
    if (!uid || !isFirebaseConfigured || !db) return;
    try {
      await setDoc(doc(db, 'usage', `${uid}_${date}`), { ...toUsageWrite(String(uid), date, day, increment), lastAt: serverTimestamp() }, { merge: true });
    } catch (err) {
      console.warn('recordUsage failed:', err.message);
    }
  }, []);

  // Admin-only: every usage doc from `fromDate` (YYYY-MM-DD) on. One read per
  // member per active day, fetched once per view (not a live listener).
  const fetchUsage = useCallback(async (fromDate) => {
    if (!isFirebaseConfigured || !db) return [];
    const snap = await getDocs(query(collection(db, 'usage'), where('date', '>=', fromDate)));
    return snap.docs.map((d) => d.data());
  }, []);

  // Admin-only feed of the audit trail (approvals, rejections, promotions, email
  // changes), newest first. Written server-side by Cloud Functions; the rules
  // allow only admins to read it, so non-admin callers get an empty list.
  const subscribeAuditLog = useCallback((callback, max = 50) => {
    if (!isFirebaseConfigured || !db) { callback([]); return () => {}; }
    const q = query(collection(db, 'auditLog'), orderBy('at', 'desc'), limit(max));
    return onSnapshot(q, (snap) => {
      callback(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    }, (err) => { console.warn('auditLog subscription failed:', err.message); callback([]); });
  }, []);

  // Admin-only: every audit entry with one of `actions`, for features that need
  // a full history of one kind rather than the recent-activity window (orphan
  // alerts, who decided each application). `in` on one field needs no
  // composite index.
  const subscribeAuditByAction = useCallback((actions, callback) => {
    if (!isFirebaseConfigured || !db) { callback([]); return () => {}; }
    const q = query(collection(db, 'auditLog'), where('action', 'in', actions));
    return onSnapshot(q, (snap) => {
      callback(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    }, (err) => { console.warn('auditLog subscription failed:', err.message); callback([]); });
  }, []);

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
  const batchUpdateItems = useCallback(async (colName, itemsToUpdate, localSetter) => {
    if (!itemsToUpdate || itemsToUpdate.length === 0) return;
    if (isFirebaseConfigured && db) {
      const liveList = liveRef.current[colName] || [];
      const writes = itemsToUpdate
        .map((item) => {
          const live = liveList.find((i) => i && i.id === item.id);
          return live ? { item, live, patch: computeSavePatch(live, item) } : null;
        })
        .filter((w) => w && !isEmptyPatch(w.patch));
      if (writes.length === 0) return;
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
      }
    } else {
      localSetter((prev) => {
        const map = new Map(itemsToUpdate.map((i) => [i.id, i]));
        const updated = prev.map((i) => map.get(i.id) || i);
        setLocal(`su-${colName}`, updated);
        return updated;
      });
    }
  }, [notify]);

  const batchUpdateMembers = useCallback((items) => batchUpdateItems('members', items, setMembers), [batchUpdateItems]);
  const batchUpdateEvents = useCallback((items) => batchUpdateItems('events', items, setEvents), [batchUpdateItems]);

  // Note: auto-archiving of completed projects is handled server-side by the
  // archiveCompletedProjects scheduled Cloud Function (every 15 min), rather
  // than a client-side interval that fires in every open tab.

  // Expose the public directory to consumers. In local (no-Firebase) mode
  // there is no directory collection, so derive it from members for dev parity.
  const publicDirectory = useMemo(() => {
    if (isFirebaseConfigured) return directory;
    return members.map((m) => ({ id: m.id, name: m.name, role: m.role, department: m.department }));
  }, [directory, members]);

  // Archived (former) members stay in `members` for the Team → Archive view
  // and history lookups; every picker, list and count uses this instead.
  const activeMembers = useMemo(
    () => (Array.isArray(members) ? members : []).filter((m) => m && !isArchivedMember(m)),
    [members]
  );

  // Memoize the context value so consumers only re-render when actual data
  // changes, not on every provider render. All handlers have stable identity
  // (useCallback), so the value changes only when a state slice changes.
  const value = useMemo(() => ({
    members,
    activeMembers,
    directory: publicDirectory,
    projects,
    events,
    announcements,
    departments,
    eventTypes,
    applications,
    dataReady,
    error,
    isCloudConnected: isFirebaseConfigured && !!db,
    saveMember,
    deleteMember,
    archiveMember,
    restoreMember,
    promoteToAdmin,
    removeAdmin,
    fetchAdminRoster,
    isOwner: ownerInfo.isOwner,
    ownerConfigured: ownerInfo.ownerConfigured,
    saveProject,
    deleteProject,
    joinProject,
    leaveProject,
    setGoing,
    getMemberActivity,
    nudgeMember,
    saveEvent,
    deleteEvent,
    saveAnnouncement,
    deleteAnnouncement,
    saveDepartment,
    deleteDepartment,
    saveEventType,
    deleteEventType,
    saveApplication,
    deleteApplication,
    suggestions,
    saveSuggestion,
    deleteSuggestion,
    meetings,
    saveMeeting,
    deleteMeeting,
    settings,
    saveSetting,
    subscribeTasks,
    saveTask,
    deleteTask,
    subscribeMyTasks,
    markAnnouncementRead,
    subscribeAnnouncementReads,
    subscribeNotificationState,
    saveNotificationState,
    subscribeAuditLog,
    subscribeMeetingActions,
    subscribeMyActions,
    saveAction,
    setActionDone,
    deleteAction,
    sendActionToProject,
    addProjectResource,
    removeProjectResource,
    templates,
    saveTemplate,
    deleteTemplate,
    kudos,
    sendKudos,
    deleteKudos,
    subscribeChat,
    subscribeVotes,
    castVote,
    sendChatMessage,
    deleteChatMessage,
    markChatSeen,
    chatMeta,
    chatSeen,
    unreadChats,
    recordUsage,
    fetchUsage,
    subscribeOrphanAlerts,
    subscribeApplicationDecisions,
    batchUpdateMembers,
    batchUpdateEvents,
    currentUser,
    authLoading,
    login,
    register,
    signUp: register,
    logout,
    approveMember,
    rejectApplication,
    resetPassword,
    changePassword,
    checkPasswordPolicy,
    getMinPasswordLength,
    changeMemberEmail,
    connectTelegram,
    loginWithGoogle,
    adminTelegramLink,
  }), [
    members, activeMembers, publicDirectory, projects, events, announcements, departments, eventTypes,
    applications, suggestions, meetings, settings, dataReady, error,
    currentUser, authLoading,
    saveMember, deleteMember, archiveMember, restoreMember, promoteToAdmin, saveProject, deleteProject, joinProject, leaveProject, saveEvent, deleteEvent, setGoing, getMemberActivity, nudgeMember,
    saveAnnouncement, deleteAnnouncement, saveDepartment, deleteDepartment,
    saveEventType, deleteEventType, saveApplication, deleteApplication,
    saveSuggestion, deleteSuggestion, saveMeeting, deleteMeeting, saveSetting,
    subscribeTasks, saveTask, deleteTask, subscribeMyTasks, markAnnouncementRead, subscribeAnnouncementReads,
    subscribeNotificationState, saveNotificationState, subscribeAuditLog, subscribeMeetingActions, subscribeMyActions, saveAction, setActionDone, deleteAction, sendActionToProject, addProjectResource, removeProjectResource, templates, saveTemplate, deleteTemplate, kudos, sendKudos, deleteKudos, subscribeChat, subscribeVotes, castVote, sendChatMessage, deleteChatMessage, markChatSeen, chatMeta, chatSeen, unreadChats, recordUsage, fetchUsage, subscribeOrphanAlerts, subscribeApplicationDecisions,
    batchUpdateMembers, batchUpdateEvents,
    login, register, logout, approveMember, rejectApplication, resetPassword, changePassword,
    checkPasswordPolicy, getMinPasswordLength, changeMemberEmail, connectTelegram, loginWithGoogle, adminTelegramLink,
    removeAdmin, ownerInfo,
  ]);

  return (
    <DataContext.Provider value={value}>
      {children}
    </DataContext.Provider>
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
 * @typedef {Object} Announcement
 * @property {string} id
 * @property {string} title
 * @property {string} [status]       'proposed' | 'published' | 'denied'.
 * @property {string} [proposedBy]
 */

/**
 * The value provided by {@link DataProvider}. Every handler has a stable identity
 * (useCallback), so the context value changes only when a data slice changes.
 *
 * State slices are live mirrors of Firestore (cloud mode) or localStorage (local
 * fallback mode). All `save*`/`delete*` handlers do an optimistic local update and,
 * in cloud mode, persist to Firestore — surfacing permission/quota failures as toasts.
 *
 * @typedef {Object} DataContextValue
 * @property {Member[]} members      Everyone, including archived (former) members.
 * @property {Member[]} activeMembers  `members` minus archived — use for pickers, lists and counts.
 * @property {{id:string,name:string,role:string,department:string}[]} directory Public, non-PII subset.
 * @property {Project[]} projects
 * @property {EventItem[]} events
 * @property {Announcement[]} announcements
 * @property {{id:string,name:string}[]} departments
 * @property {Object[]} eventTypes
 * @property {Object[]} applications  Pending/decided registrations (admin-only reads).
 * @property {Object[]} suggestions   Member feedback (own for members, all for admins).
 * @property {Meeting[]} meetings
 * @property {Object} settings        Keyed by settings doc id (e.g. `registration`).
 * @property {boolean} dataReady  True once every approved-only subscription has
 *   delivered its first snapshot (or errored), i.e. the workspace has its data.
 *   Always true in local/offline mode; resets to false on sign-out.
 * @property {?string} error
 * @property {boolean} isCloudConnected  True in Firebase-backed mode.
 * @property {?Member} currentUser    Non-null only for an approved account.
 * @property {boolean} authLoading
 *
 * @property {(m: Member, opts?: SaveOptions) => void} saveMember
 * @property {(m: Member) => Promise<boolean>} deleteMember  Permanent (resolves false if the callable failed — it already toasted); revokes claims + Auth account before removing the doc.
 * @property {(m: Member) => Promise<void>} archiveMember  Offboard to former members; in cloud mode also revokes claims + tokens.
 * @property {(m: Member) => Promise<void>} restoreMember  Re-activate an archived member (approved claim only, never admin).
 * @property {(m: Member) => Promise<void>} promoteToAdmin  Admin-only: grant the `admin` claim server-side (audited). The only in-app route back to admin after restoreMember.
 * @property {(items: Member[]) => void} batchUpdateMembers
 * @property {(p: Project, opts?: SaveOptions) => void} saveProject
 * @property {(p: Project) => void} deleteProject
 * @property {(p: Project) => Promise<boolean>} joinProject  Add the signed-in member to a running project.
 * @property {(p: Project) => Promise<boolean>} leaveProject Remove the signed-in member from a project.
 * @property {(e: EventItem, going: boolean) => Promise<boolean>} setGoing  RSVP the signed-in member to an event.
 * @property {() => Promise<{generatedAt: number, totals: Object, rows: Object[]}>} getMemberActivity  Admin-only member activity.
 * @property {(uid: string, name: string) => Promise<number>} nudgeMember  Admin-only Telegram nudge; resolves to messages sent.
 * @property {(e: EventItem, opts?: SaveOptions) => void} saveEvent
 * @property {(e: EventItem) => void} deleteEvent
 * @property {(items: EventItem[]) => void} batchUpdateEvents
 * @property {(a: Announcement, opts?: SaveOptions) => void} saveAnnouncement
 * @property {(a: Announcement) => void} deleteAnnouncement
 * @property {(d: Object) => void} saveDepartment
 * @property {(d: Object|string) => void} deleteDepartment
 * @property {(et: Object) => void} saveEventType
 * @property {(et: Object) => void} deleteEventType
 * @property {(app: Object) => void} saveApplication
 * @property {(app: Object) => void} deleteApplication
 * @property {(s: Object) => void} saveSuggestion
 * @property {(s: Object) => void} deleteSuggestion
 * @property {(m: Meeting, opts?: SaveOptions) => void} saveMeeting
 * @property {(m: Meeting) => void} deleteMeeting
 * @property {(docId: string, data: Object) => Promise<void>} saveSetting
 *
 * @property {(projectId: string, cb: (tasks: Object[]) => void) => () => void} subscribeTasks
 * @property {(projectId: string, task: Object, opts?: {base?: Object}) => Promise<void>} saveTask  Field-level patch when given the base the edit started from; create otherwise.
 * @property {(projectId: string, taskId: string) => Promise<void>} deleteTask
 * @property {(uid: string, cb: (tasks: Object[]) => void) => () => void} subscribeMyTasks
 * @property {(announcementId: string, uid: string) => Promise<void>} markAnnouncementRead
 * @property {(announcementId: string, cb: (uids: string[]) => void) => () => void} subscribeAnnouncementReads
 * @property {(uid: string, cb: (state: ?{readIds:string[],clearedIds:string[]}) => void) => () => void} subscribeNotificationState
 * @property {(uid: string, data: {readIds?:string[],clearedIds?:string[]}) => Promise<void>} saveNotificationState
 * @property {(cb: (entries: Object[]) => void, max?: number) => () => void} subscribeAuditLog  Admin-only audit trail.
 * @property {(kind: 'projects'|'events', id: string, cb: (msgs: Object[]|null, err?: Error) => void) => () => void} subscribeChat  Live messages of a project/event chat (last 200).
 * @property {(kind: string, id: string, msg: {text?: string, photo?: string, mentions?: string[]}) => Promise<void>} sendChatMessage
 * @property {(kind: string, id: string, msgId: string) => Promise<void>} deleteChatMessage  Author or admin (rules).
 * @property {(kind: string, id: string) => void} markChatSeen
 * @property {Object<string, true>} unreadChats  chatKey -> true for chats with unseen messages the member is part of.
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
 * Access the app-wide data/auth context. Must be used within {@link DataProvider}.
 * @returns {DataContextValue}
 */
// eslint-disable-next-line react-refresh/only-export-components
export const useData = () => useContext(DataContext);
