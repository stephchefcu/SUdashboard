import { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { db, isFirebaseConfigured } from '../firebase/config';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import defaultTeamData from '../data/teamData';
import defaultProjectsData from '../data/projectsData';
import {
  eventsData as defaultEvents,
  announcementsData as defaultAnnouncements,
} from '../data/eventsData';
import { defaultMeetings } from '../data/meetingsData';
import { defaultTasksByProject } from '../data/tasksData';

const DataContext = createContext();

const defaultDepts = [
  { id: 'dept-1', name: 'Executive' },
  { id: 'dept-2', name: 'Events' },
  { id: 'dept-3', name: 'Marketing' },
  { id: 'dept-4', name: 'Finance' },
  { id: 'dept-5', name: 'Welfare' },
  { id: 'dept-6', name: 'Academic Affairs' }
];

const defaultEventTypes = [
  { id: 'et-1', name: 'Social' },
  { id: 'et-2', name: 'Academic' },
  { id: 'et-3', name: 'Sports' },
  { id: 'et-4', name: 'Welfare' },
  { id: 'et-5', name: 'General' }
];

const defaultApplications = [
  { id: 'app-1', name: 'Elena Rostova', email: 'elena.r@uni.edu', department: 'Events', reason: 'Passionate about organizing campus festivals and student mixers.', status: 'pending', createdAt: new Date(Date.now() - 3600000 * 2).toISOString() },
  { id: 'app-2', name: 'Marcus Chen', email: 'm.chen@uni.edu', department: 'Marketing', reason: 'Experienced in graphic design and social media management.', status: 'pending', createdAt: new Date(Date.now() - 3600000 * 5).toISOString() }
];

const defaultSuggestions = [
  { id: 'sug-1', name: 'Anonymous Student', email: 'No email provided', topic: 'Welfare', message: 'More quiet study spaces needed in the student union building during exam weeks.', date: new Date(Date.now() - 3600000 * 3).toISOString() },
  { id: 'sug-2', name: 'Sarah Jenkins', email: 's.jenkins@uni.edu', topic: 'Events', message: 'Would love to see an inter-faculty sports tournament this spring!', date: new Date(Date.now() - 3600000 * 12).toISOString() }
];

export function DataProvider({ children }) {
  // Local fallback state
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
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
    } catch (err) {
      console.warn('Error saving local:', err);
    }
  };

  const [members, setMembers] = useState(() => isFirebaseConfigured ? [] : getLocal('su-members', []));
  const [projects, setProjects] = useState(() => isFirebaseConfigured ? [] : getLocal('su-projects', []));
  const [events, setEvents] = useState(() => isFirebaseConfigured ? [] : getLocal('su-events', []));
  const [announcements, setAnnouncements] = useState(() => isFirebaseConfigured ? [] : getLocal('su-announcements', []));
  const [departments, setDepartments] = useState(() => isFirebaseConfigured ? [] : getLocal('su-departments', []));
  const [eventTypes, setEventTypes] = useState(() => isFirebaseConfigured ? [] : getLocal('su-event-types', []));
  const [applications, setApplications] = useState(() => isFirebaseConfigured ? [] : getLocal('su-applications', []));
  const [suggestions, setSuggestions] = useState(() => isFirebaseConfigured ? [] : getLocal('su-suggestions', []));
  const [meetings, setMeetings] = useState(() => isFirebaseConfigured ? [] : getLocal('su-meetings', defaultMeetings));
  const [settings, setSettings] = useState(() => isFirebaseConfigured ? {} : getLocal('su-settings', {
    registration: {
      cities: ['Tashkent', 'Samarkand', 'Bukhara', 'Namangan', 'Andijan', 'Fergana', 'Nukus', 'Khiva'],
      branches: ['Main Campus', 'North Campus', 'South Campus', 'City Center Campus', 'Online / Remote'],
      departments: ['Executive', 'Events', 'Marketing', 'Finance', 'Welfare', 'Academic Affairs', 'General']
    }
  }));
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [sessionUser, setSessionUser] = useState(() => {
    try {
      const saved = window.localStorage.getItem('su-auth-user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [authLoading, setAuthLoading] = useState(false);

  const currentUser = useMemo(() => {
    if (!sessionUser) {
      const localAdmin = window.sessionStorage.getItem('su-admin-auth') === 'true';
      if (localAdmin) {
        return { id: 'member-suadmin', uid: 'member-suadmin', name: 'SU Administrator', isAdmin: true, email: 'admin@studentunion.edu', role: 'Executive Admin' };
      }
      return null;
    }
    if (sessionUser.uid === 'member-suadmin') {
      return { id: 'member-suadmin', uid: 'member-suadmin', name: 'SU Administrator', isAdmin: true, email: 'admin@studentunion.edu', role: 'Executive Admin' };
    }
    const foundMember = members.find((m) => {
      return (m.email && m.email.toLowerCase() === sessionUser.email?.toLowerCase()) ||
             (m.uid && m.uid === sessionUser.uid) ||
             (m.id && m.id === sessionUser.uid);
    });
    return {
      uid: sessionUser.uid,
      email: sessionUser.email,
      ...foundMember,
      isAdmin: foundMember ? !!foundMember.isAdmin : false
    };
  }, [sessionUser, members]);

  const login = async (emailOrUsername, password) => {
    const input = (emailOrUsername || '').trim().toLowerCase();
    
    if ((input === 'admin' || input === 'admin@studentunion.edu') && password === 'suadmin2026') {
      window.sessionStorage.setItem('su-admin-auth', 'true');
      const adminObj = { id: 'member-suadmin', uid: 'member-suadmin', name: 'SU Administrator', isAdmin: true, email: 'admin@studentunion.edu', role: 'Executive Admin' };
      setSessionUser({ uid: 'member-suadmin', email: 'admin@studentunion.edu' });
      window.localStorage.setItem('su-auth-user', JSON.stringify({ uid: 'member-suadmin', email: 'admin@studentunion.edu' }));
      return adminObj;
    }

    const foundMember = members.find(m => (m.email && m.email.toLowerCase() === input) || (m.username && m.username.toLowerCase() === input));

    if (foundMember) {
      const userObj = { uid: foundMember.uid || foundMember.id, email: foundMember.email };
      setSessionUser(userObj);
      window.localStorage.setItem('su-auth-user', JSON.stringify(userObj));
      return foundMember;
    }
    throw new Error('Member account not found in database. Please check your credentials or register.');
  };

  const register = async (emailOrData, passwordArg, nameArg, additionalData = {}) => {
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

    const mockId = 'user-' + Date.now();

    const newMember = {
      id: mockId,
      uid: mockId,
      name: (name || emailPrefix || 'Member').trim(),
      email: email.trim().toLowerCase(),
      username: generatedUsername,
      isAdmin: false,
      role: data.role || 'Member',
      department: data.department || 'General',
      branch: data.branch || 'Main Campus',
      city: data.city || 'Tashkent',
      phone: data.phone || '',
      birthDate: data.birthDate || '',
      telegram: data.telegram || '',
      currentSchool: data.currentSchool || '',
      dreamUniversity: data.dreamUniversity || '',
      major: data.major || '',
      faculty: data.faculty || 'General',
      level: data.level || 'Undergraduate',
      year: data.year || 'Year 1',
      interests: Array.isArray(data.interests) ? data.interests : (data.interests ? data.interests.split(',').map(s => s.trim()).filter(Boolean) : []),
      skills: Array.isArray(data.skills) ? data.skills : (data.skills ? data.skills.split(',').map(s => s.trim()).filter(Boolean) : []),
      bio: data.bio || 'Student Union member.',
      socialLinks: {
        linkedin: data.socialLinks?.linkedin || data.linkedin || '',
        instagram: data.socialLinks?.instagram || data.instagram || ''
      },
      avatar: data.avatar || '',
      joinDate: new Date().toISOString().split('T')[0]
    };

    if (isFirebaseConfigured && db) {
      try {
        await setDoc(doc(db, 'members', mockId), newMember);
      } catch (dbErr) {
        console.error('Direct Firestore save failed, using local storage:', dbErr);
        saveMember(newMember);
      }
    } else {
      saveMember(newMember);
    }

    const userObj = { uid: mockId, email: newMember.email };
    setSessionUser(userObj);
    window.localStorage.setItem('su-auth-user', JSON.stringify(userObj));
    return { user: userObj };
  };

  const logout = async () => {
    window.sessionStorage.removeItem('su-admin-auth');
    window.localStorage.removeItem('su-auth-user');
    setSessionUser(null);
  };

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
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubMembers = onSnapshot(collection(db, 'members'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setMembers(list);
      setLocal('su-members', list);
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (members):', err);
    });

    const unsubProjects = onSnapshot(collection(db, 'projects'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setProjects(list);
      setLocal('su-projects', list);
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (projects):', err);
    });

    const unsubEvents = onSnapshot(collection(db, 'events'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setEvents(list);
      setLocal('su-events', list);
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (events):', err);
    });

    const unsubAnnouncements = onSnapshot(collection(db, 'announcements'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setAnnouncements(list);
      setLocal('su-announcements', list);
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (announcements):', err);
    });

    const unsubDepartments = onSnapshot(collection(db, 'departments'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setDepartments(list);
      setLocal('su-departments', list);
      setLoading(false);
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (departments):', err);
      setLoading(false);
    });

    const unsubEventTypes = onSnapshot(collection(db, 'eventTypes'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setEventTypes(list);
      setLocal('su-event-types', list);
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (eventTypes):', err);
    });

    const unsubApplications = onSnapshot(collection(db, 'applications'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setApplications(list);
      setLocal('su-applications', list);
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (applications):', err);
    });

    const unsubSuggestions = onSnapshot(collection(db, 'suggestions'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setSuggestions(list);
      setLocal('su-suggestions', list);
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (suggestions):', err);
    });

    const unsubMeetings = onSnapshot(collection(db, 'meetings'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setMeetings(list);
      setLocal('su-meetings', list);
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (meetings):', err);
    });

    const unsubSettings = onSnapshot(collection(db, 'settings'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      const map = list.reduce((acc, curr) => ({ ...acc, [curr.id]: curr }), {});
      
      if (!map.registration) {
        map.registration = {
          cities: ['Tashkent', 'Samarkand', 'Bukhara', 'Namangan', 'Andijan', 'Fergana', 'Nukus', 'Khiva'],
          branches: ['Main Campus', 'North Campus', 'South Campus', 'City Center Campus', 'Online / Remote'],
          departments: ['Executive', 'Events', 'Marketing', 'Finance', 'Welfare', 'Academic Affairs', 'General']
        };
        if (db) {
          setDoc(doc(db, 'settings', 'registration'), map.registration, { merge: true }).catch(console.error);
        }
      }
      setSettings(map);
      setLocal('su-settings', map);
    }, (err) => {
      console.error('Firestore subscription error (settings):', err);
    });

    return () => {
      unsubMembers();
      unsubProjects();
      unsubEvents();
      unsubAnnouncements();
      unsubDepartments();
      unsubEventTypes();
      unsubApplications();
      unsubSuggestions();
      unsubMeetings();
      unsubSettings();
    };
  }, []);

  // ----- CRUD HELPERS -----
  const saveItem = async (colName, item, localSetter) => {
    if (isFirebaseConfigured && db) {
      try {
        await setDoc(doc(db, colName, String(item.id)), item);
      } catch (err) {
        console.warn(`Background Firestore save warning (${colName}):`, err);
      }
    } else {
      localSetter((prev) => {
        const exists = prev.some((i) => i.id === item.id);
        const updated = exists
          ? prev.map((i) => (i.id === item.id ? item : i))
          : [...prev, item];
        setLocal(`su-${colName}`, updated);
        return updated;
      });
    }
  };

  const deleteItem = async (colName, itemOrId, localSetter) => {
    const id = typeof itemOrId === 'object' ? itemOrId.id : itemOrId;
    if (isFirebaseConfigured && db) {
      try {
        await deleteDoc(doc(db, colName, String(id)));
      } catch (err) {
        console.warn(`Background Firestore delete warning (${colName}):`, err);
      }
    } else {
      localSetter((prev) => {
        const updated = prev.filter((i) => i.id !== id);
        setLocal(`su-${colName}`, updated);
        return updated;
      });
    }
  };

  const saveMember = (m) => saveItem('members', m, setMembers, members);
  const deleteMember = (m) => deleteItem('members', m, setMembers, members);

  const saveProject = (p) => {
    let updatedProject = p;
    if (p.status === 'done' && !p.completedAt) {
      updatedProject = { ...p, completedAt: new Date().toISOString() };
    } else if (p.status !== 'done' && p.completedAt) {
      const { completedAt: _, ...rest } = p;
      updatedProject = rest;
    }
    saveItem('projects', updatedProject, setProjects, projects);
  };
  const deleteProject = (p) => deleteItem('projects', p, setProjects, projects);

  const saveEvent = (e) => saveItem('events', e, setEvents, events);
  const deleteEvent = (e) => deleteItem('events', e, setEvents, events);

  const saveAnnouncement = (a) => saveItem('announcements', a, setAnnouncements, announcements);
  const deleteAnnouncement = (a) => deleteItem('announcements', a, setAnnouncements, announcements);

  const saveDepartment = (d) => saveItem('departments', d, setDepartments, departments);
  const deleteDepartment = (d) => deleteItem('departments', d, setDepartments, departments);

  const saveEventType = (et) => saveItem('eventTypes', et, setEventTypes, eventTypes);
  const deleteEventType = (et) => deleteItem('eventTypes', et, setEventTypes, eventTypes);

  const saveApplication = (app) => saveItem('applications', app, setApplications, applications);
  const deleteApplication = (app) => deleteItem('applications', app, setApplications, applications);

  const saveSuggestion = (sug) => saveItem('suggestions', sug, setSuggestions);
  const deleteSuggestion = (sug) => deleteItem('suggestions', sug, setSuggestions);

  const saveMeeting = (m) => saveItem('meetings', m, setMeetings);

  const saveSetting = async (docId, data) => {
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
  };
  const deleteMeeting = (m) => deleteItem('meetings', m, setMeetings);

  const subscribeTasks = (projectId, callback) => {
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
  };

  const saveTask = async (projectId, task) => {
    if (isFirebaseConfigured && db) {
      const docRef = doc(db, 'projects', String(projectId), 'tasks', String(task.id));
      await setDoc(docRef, task);
    } else {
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
  };

  const deleteTask = async (projectId, taskId) => {
    if (isFirebaseConfigured && db) {
      const docRef = doc(db, 'projects', String(projectId), 'tasks', String(taskId));
      await deleteDoc(docRef);
    } else {
      const nextTasks = currentTasks.filter(t => t.id !== taskId);
      setLocal(`su-tasks-${projectId}`, nextTasks);
    }
  };

  const batchUpdateItems = async (colName, itemsToUpdate, localSetter) => {
    if (!itemsToUpdate || itemsToUpdate.length === 0) return;
    if (isFirebaseConfigured && db) {
      try {
        const batch = writeBatch(db);
        itemsToUpdate.forEach((item) => {
          batch.set(doc(db, colName, String(item.id)), item);
        });
        await batch.commit();
      } catch (err) {
        console.error(`Error batch updating ${colName}:`, err);
        localSetter((prev) => {
          const map = new Map(itemsToUpdate.map((i) => [i.id, i]));
          return prev.map((i) => map.get(i.id) || i);
        });
      }
    } else {
      localSetter((prev) => {
        const map = new Map(itemsToUpdate.map((i) => [i.id, i]));
        const updated = prev.map((i) => map.get(i.id) || i);
        setLocal(`su-${colName}`, updated);
        return updated;
      });
    }
  };

  const batchUpdateMembers = (items) => batchUpdateItems('members', items, setMembers);
  const batchUpdateEvents = (items) => batchUpdateItems('events', items, setEvents);

  // Auto-archive done projects after 1 hour (CRIT-06 fix)
  const projectsRef = useRef(projects);
  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  useEffect(() => {
    const checkAndArchive = () => {
      const now = Date.now();
      const currentProjects = projectsRef.current;
      currentProjects.forEach((p) => {
        if (p && p.status === 'done' && p.completedAt) {
          const completedTime = new Date(p.completedAt).getTime();
          const diffMs = now - completedTime;
          if (!isNaN(diffMs) && diffMs >= 3600000) {
            const archivedProject = { ...p, status: 'archived' };
            saveItem('projects', archivedProject, setProjects);
          }
        }
      });
    };

    const intervalId = setInterval(checkAndArchive, 60000);
    return () => clearInterval(intervalId);
  }, []);

  // ----- CLEAN DATABASE -----
  const cleanDatabase = async () => {
    if (!isFirebaseConfigured || !db) {
      alert('Firebase is not configured yet. Add your VITE_FIREBASE_* keys to .env first.');
      return;
    }

    if (!window.confirm('WARNING: This will completely wipe all documents from all collections in Firestore. Continue?')) {
      return;
    }

    try {
      setLoading(true);
      const colNames = ['members', 'projects', 'events', 'announcements', 'departments', 'eventTypes', 'applications', 'suggestions', 'meetings'];
      for (const colName of colNames) {
        const snap = await getDocs(collection(db, colName));
        for (const d of snap.docs) {
          if (colName === 'projects') {
            const tasksSnap = await getDocs(collection(db, 'projects', d.id, 'tasks'));
            for (const tDoc of tasksSnap.docs) {
              await deleteDoc(tDoc.ref);
            }
          }
          await deleteDoc(d.ref);
        }
      }

      setMembers([]);
      setProjects([]);
      setEvents([]);
      setAnnouncements([]);
      setDepartments([]);
      setEventTypes([]);
      setApplications([]);
      setSuggestions([]);
      setMeetings([]);
      alert('Database cleaned successfully! All collections are now completely empty.');
    } catch (err) {
      console.error('Error cleaning database:', err);
      alert('Error cleaning database: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  // ----- SEED DATABASE -----
  const seedDatabase = async () => {
    if (!isFirebaseConfigured || !db) {
      alert('Firebase is not configured yet. Add your VITE_FIREBASE_* keys to .env first.');
      return;
    }

    if (!window.confirm('This will clean up/delete existing database records and replace them with the default test data. Continue?')) {
      return;
    }

    try {
      setLoading(true);

      // Step 1: Clean up existing database documents
      const colNames = ['members', 'projects', 'events', 'announcements', 'departments', 'eventTypes', 'applications', 'suggestions', 'meetings'];
      for (const colName of colNames) {
        const snap = await getDocs(collection(db, colName));
        for (const d of snap.docs) {
          if (colName === 'projects') {
            const tasksSnap = await getDocs(collection(db, 'projects', d.id, 'tasks'));
            for (const tDoc of tasksSnap.docs) {
              await deleteDoc(tDoc.ref);
            }
          }
          await deleteDoc(d.ref);
        }
      }

      // Step 2: Write default test data
      const batch = writeBatch(db);

      defaultTeamData.forEach((m) => batch.set(doc(db, 'members', String(m.id)), m));
      defaultProjectsData.forEach((p) => batch.set(doc(db, 'projects', String(p.id)), p));
      defaultEvents.forEach((e) => batch.set(doc(db, 'events', String(e.id)), e));
      defaultAnnouncements.forEach((a) => batch.set(doc(db, 'announcements', String(a.id)), a));
      defaultDepts.forEach((d) => batch.set(doc(db, 'departments', String(d.id)), d));
      defaultEventTypes.forEach((et) => batch.set(doc(db, 'eventTypes', String(et.id)), et));
      defaultApplications.forEach((app) => batch.set(doc(db, 'applications', String(app.id)), app));
      defaultSuggestions.forEach((sug) => batch.set(doc(db, 'suggestions', String(sug.id)), sug));
      defaultMeetings.forEach((m) => batch.set(doc(db, 'meetings', String(m.id)), m));
      batch.set(doc(db, 'settings', 'registration'), {
        cities: ['Tashkent', 'Samarkand', 'Bukhara', 'Namangan', 'Andijan', 'Fergana', 'Nukus', 'Khiva'],
        branches: ['Main Campus', 'North Campus', 'South Campus', 'City Center Campus', 'Online / Remote'],
        departments: ['Executive', 'Events', 'Marketing', 'Finance', 'Welfare', 'Academic Affairs', 'General']
      });
      Object.entries(defaultTasksByProject).forEach(([projId, tasks]) => {
        tasks.forEach((t) => batch.set(doc(db, 'projects', String(projId), 'tasks', String(t.id)), t));
      });

      await batch.commit();
      alert('Successfully cleaned up and seeded default mock data to Firebase Firestore!');
      setLoading(false);
    } catch (err) {
      console.error('Seed error:', err);
      alert(`Error seeding database: ${err.message}`);
      setLoading(false);
    }
  };

  return (
    <DataContext.Provider
      value={{
        members,
        projects,
        events,
        announcements,
        departments,
        eventTypes,
        applications,
        loading,
        error,
        isCloudConnected: isFirebaseConfigured && !!db,
        saveMember,
        deleteMember,
        saveProject,
        deleteProject,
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
        batchUpdateMembers,
        batchUpdateEvents,
        cleanDatabase,
        seedDatabase,
        currentUser,
        authLoading,
        login,
        register,
        signUp: register,
        logout,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export const useData = () => useContext(DataContext);
