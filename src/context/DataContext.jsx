import { createContext, useContext, useState, useEffect } from 'react';
import { db, isFirebaseConfigured } from '../firebase/config';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import defaultTeamData from '../data/teamData';
import defaultProjectsData from '../data/projectsData';
import {
  eventsData as defaultEvents,
  announcementsData as defaultAnnouncements,
} from '../data/eventsData';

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
        window.localStorage.removeItem('su-admins');
        window.localStorage.setItem('su-storage-purged-v8', 'true');
        return def;
      }
      const item = window.localStorage.getItem(key);
      if (item) {
        const parsed = JSON.parse(item);
        if (Array.isArray(parsed) && parsed.length === 0 && (key === 'su-applications' || key === 'su-suggestions')) {
          return def;
        }
        return parsed;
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
  const [admins, setAdmins] = useState(() => isFirebaseConfigured ? [] : getLocal('su-admins', []));
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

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
      setLocal('su-admins', admins);
    }
  }, [admins]);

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

    const unsubAdmins = onSnapshot(collection(db, 'admins'), (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      setAdmins(list);
      setLocal('su-admins', list);
    }, (err) => {
      setError(err.message);
      console.error('Firestore subscription error (admins):', err);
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
      unsubAdmins();
    };
  }, []);

  // ----- CRUD HELPERS -----
  const saveItem = async (colName, item, localSetter, localArr) => {
    // Optimistic instant state update
    const exists = localArr.some((i) => i.id === item.id);
    const updated = exists
      ? localArr.map((i) => (i.id === item.id ? item : i))
      : [...localArr, item];
    localSetter(updated);
    setLocal(`su-${colName}`, updated);

    if (isFirebaseConfigured && db) {
      try {
        await setDoc(doc(db, colName, String(item.id)), item);
      } catch (err) {
        console.warn(`Background Firestore save warning (${colName}):`, err);
      }
    }
  };

  const deleteItem = async (colName, itemOrId, localSetter, localArr) => {
    const id = typeof itemOrId === 'object' ? itemOrId.id : itemOrId;
    // Optimistic instant deletion
    const updated = localArr.filter((i) => i.id !== id);
    localSetter(updated);
    setLocal(`su-${colName}`, updated);

    if (isFirebaseConfigured && db) {
      try {
        await deleteDoc(doc(db, colName, String(id)));
      } catch (err) {
        console.warn(`Background Firestore delete warning (${colName}):`, err);
      }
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

  const saveSuggestion = (sug) => saveItem('suggestions', sug, setSuggestions, suggestions);
  const deleteSuggestion = (sug) => deleteItem('suggestions', sug, setSuggestions, suggestions);

  const saveAdmin = (adm) => saveItem('admins', adm, setAdmins, admins);
  const deleteAdmin = (adm) => deleteItem('admins', adm, setAdmins, admins);

  // Auto-archive done projects after 1 hour
  useEffect(() => {
    const checkAndArchive = () => {
      const now = Date.now();
      let changed = false;
      const updatedList = projects.map((p) => {
        if (p && p.status === 'done' && p.completedAt) {
          const completedTime = new Date(p.completedAt).getTime();
          const diffMs = now - completedTime;
          if (!isNaN(diffMs) && diffMs >= 3600000) {
            changed = true;
            return { ...p, status: 'archived' };
          }
        }
        return p;
      });

      if (changed) {
        updatedList.forEach((p, idx) => {
          if (p.status === 'archived' && projects[idx].status !== 'archived') {
            saveItem('projects', p, setProjects, updatedList);
          }
        });
      }
    };

    checkAndArchive();
    const intervalId = setInterval(checkAndArchive, 60000);
    return () => clearInterval(intervalId);
  }, [projects]);

  // ----- SEED DATABASE -----
  const seedDatabase = async () => {
    if (!isFirebaseConfigured || !db) {
      alert('Firebase is not configured yet. Add your VITE_FIREBASE_* keys to .env first.');
      return;
    }

    try {
      setLoading(true);
      const batch = writeBatch(db);

      defaultTeamData.forEach((m) => batch.set(doc(db, 'members', String(m.id)), m));
      defaultProjectsData.forEach((p) => batch.set(doc(db, 'projects', String(p.id)), p));
      defaultEvents.forEach((e) => batch.set(doc(db, 'events', String(e.id)), e));
      defaultAnnouncements.forEach((a) => batch.set(doc(db, 'announcements', String(a.id)), a));
      defaultDepts.forEach((d) => batch.set(doc(db, 'departments', String(d.id)), d));
      defaultEventTypes.forEach((et) => batch.set(doc(db, 'eventTypes', String(et.id)), et));
      defaultApplications.forEach((app) => batch.set(doc(db, 'applications', String(app.id)), app));
      defaultSuggestions.forEach((sug) => batch.set(doc(db, 'suggestions', String(sug.id)), sug));

      await batch.commit();
      alert('Successfully seeded default mock data to Firebase Firestore!');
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
        admins,
        saveAdmin,
        deleteAdmin,
        seedDatabase,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export const useData = () => useContext(DataContext);
