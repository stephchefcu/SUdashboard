/**
 * "Your department" — regions: reads, writes and callables. The rules decide
 * who may do what (firestore.rules: regions, departments); the counts on a
 * region come only from the server (functions/regionsIo.js).
 */
import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, where, writeBatch, updateDoc, deleteDoc, setDoc, orderBy, limit, serverTimestamp, Timestamp } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from './config';
import { DEFAULT_QUESTIONS, tashkentDay } from '../utils/regionHealth';
import { compressImage } from '../utils/helpers';
import { freePhotoSlot } from '../utils/regions';
import { storageReady, uploadPhotoAt, reportPhotoPath, deleteStoredPhoto } from './chatPhotos';

const call = (name, data) => httpsCallable(functions, name)(data).then((r) => r.data);

/** A department's regions, live. `null` while loading; [] when none (or not allowed). */
export function useRegions(deptId) {
  const [state, setState] = useState({ deptId: null, regions: null, error: null });
  useEffect(() => {
    if (!deptId || !db) return undefined;
    return onSnapshot(query(collection(db, 'regions'), where('deptId', '==', deptId)), (snap) => {
      const regions = snap.docs.map((d) => ({ ...d.data(), id: d.id }))
        .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0) || String(a.name).localeCompare(String(b.name)));
      setState({ deptId, regions, error: null });
    }, (error) => {
      console.error('Firestore subscription error (regions):', error);
      setState({ deptId, regions: [], error });
    });
  }, [deptId]);
  return state.deptId === deptId ? state : { deptId, regions: deptId ? null : [], error: null };
}

const now = () => new Date().toISOString();

/** Create the planned regions (December's import) in one batch. */
export async function createRegions(rows, byId) {
  const batch = writeBatch(db);
  rows.forEach((r) => {
    const ref = doc(collection(db, 'regions'));
    batch.set(ref, { ...r, createdAt: now(), createdBy: byId || null, updatedAt: now() });
  });
  await batch.commit();
}

export function addRegion({ deptId, name, order }, byId) {
  return setDoc(doc(collection(db, 'regions')), {
    deptId, name, order, managerId: null, headId: null, createdAt: now(), createdBy: byId || null, updatedAt: now(),
  });
}

/**
 * name / order / managerId / headId only — the rules refuse anything else. A new
 * head of region also gets `headSince`, so they don't owe reports from before.
 */
export function updateRegion(id, patch) {
  const since = 'headId' in patch ? { headSince: patch.headId ? { headId: patch.headId, day: tashkentDay() } : null } : {};
  return updateDoc(doc(db, 'regions', id), { ...patch, ...since, updatedAt: now() });
}

export const deleteRegion = (id) => deleteDoc(doc(db, 'regions', id));

/** The head's part of the department doc: deputies and the unit words. */
export function updateDeptTools(deptId, patch) {
  return updateDoc(doc(db, 'departments', deptId), { ...patch, updatedAt: now() });
}

/** Admins: which tools a department has. */
export const setDeptFeatures = (deptId, features) => updateDoc(doc(db, 'departments', deptId), { features, updatedAt: now() });

/** A one-time "add the bot to the group" link for a region (30 minutes). */
export const regionGroupLink = (regionId) => call('regionGroupLink', { regionId });
export const regionGroupUnlink = (regionId) => call('regionGroupUnlink', { regionId });

/** Move a member into ('Foreign Affairs') or out of ('') a department: admins, or that department's head. */
export const setMemberDepartment = (memberId, department) => call('setMemberDepartment', { memberId, department });

/* ---------- Phase 2: colours by hand, notes ---------- */

/**
 * A region's notes, newest first — only for those who steer it (its manager,
 * the leads, admins; never its head of region). `enabled` false: nothing read.
 */
export function useRegionNotes(regionId, enabled) {
  const [state, setState] = useState({ key: null, notes: null });
  const key = enabled && regionId ? regionId : null;
  useEffect(() => {
    if (!key || !db) return undefined;
    return onSnapshot(query(collection(db, 'regions', key, 'notes'), orderBy('at', 'desc'), limit(50)), (snap) => {
      setState({ key, notes: snap.docs.map((d) => ({ ...d.data(), id: d.id })) });
    }, (error) => {
      console.error('Firestore subscription error (region notes):', error);
      setState({ key, notes: [] });
    });
  }, [key]);
  return state.key === key ? state.notes : null;
}

export const addRegionNote = (regionId, uid, text) => setDoc(doc(collection(db, 'regions', regionId, 'notes')), {
  text: String(text).trim().slice(0, 1000), by: uid, at: serverTimestamp(), kind: 'note',
});
export const deleteRegionNote = (regionId, noteId) => deleteDoc(doc(db, 'regions', regionId, 'notes', noteId));

/**
 * Set a region's colour by hand until `until` (the end of the month), or put it
 * back to automatic (colour null). The reason goes in its notes, which only
 * those who steer it read — so the head of region doesn't see it on the map.
 */
export async function setRegionOverride(regionId, uid, colour, reason, until) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'regions', regionId), {
    override: colour ? { colour, until: Timestamp.fromDate(until), at: serverTimestamp(), by: uid } : null,
    updatedAt: now(),
  });
  batch.set(doc(collection(db, 'regions', regionId, 'notes')), {
    text: String(reason || '').trim().slice(0, 1000) || 'Back to the automatic colour',
    by: uid, at: serverTimestamp(), kind: 'override', colour: colour || null,
  });
  await batch.commit();
}

/* ---------- Phase 3: weekly reports ---------- */

/**
 * The last 8 weekly reports of each region in `regionIds`, live: { [regionId]: [report…] }.
 * Pass only regions this person may read (the rules refuse the rest: the head of that
 * region, its manager, the leads, admins). `null` while loading.
 */
export function useRegionReports(regionIds) {
  const key = [...new Set((regionIds || []).filter(Boolean))].sort().join(',');
  const [state, setState] = useState({ key: null, byRegion: null });
  useEffect(() => {
    if (!key || !db) return undefined;
    const ids = key.split(',');
    const got = {};
    const unsubs = ids.map((id) => onSnapshot(query(collection(db, 'regions', id, 'reports'), orderBy('week', 'desc'), limit(8)), (snap) => {
      got[id] = snap.docs.map((d) => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id, regionId: id }));
      if (ids.every((x) => got[x])) setState({ key, byRegion: { ...got } });
    }, (error) => {
      console.error('Firestore subscription error (region reports):', error);
      got[id] = [];
      if (ids.every((x) => got[x])) setState({ key, byRegion: { ...got } });
    }));
    return () => unsubs.forEach((u) => u());
  }, [key]);
  if (!key) return {};
  return state.key === key ? state.byRegion : null;
}

/**
 * Save the head of region's report: a draft, or sent (send = true). `existing`
 * is the report as loaded (or null): the first send is stamped once, and is what
 * "on time" goes by. After a send the server tells the region's reviewers.
 */
export async function saveReport({ regionId, deptId, week, uid, answers, eventIds, send, existing }) {
  const ref = doc(db, 'regions', regionId, 'reports', week);
  const patch = { answers, eventIds: (eventIds || []).slice(0, 20), status: send ? 'sent' : 'draft', by: uid, updatedAt: serverTimestamp() };
  if (send) {
    patch.sentAt = serverTimestamp();
    if (!existing?.firstSentAt) patch.firstSentAt = serverTimestamp();
  }
  if (existing) await updateDoc(ref, patch);
  else await setDoc(ref, { regionId, deptId, week, ...patch });
  if (send) reportChanged(regionId, week);
}

/* ---------- Photos in a weekly report (since 2026-12-19) ---------- */

// A stored photo goes up at this size; an inline one (no Storage, or the upload
// failed) must fit the rules' 150K cap with room to spare.
const STORED_PHOTO = [1600, 0.82, { maxChars: 2400000 }];
const INLINE_PHOTO = [1000, 0.72, { maxChars: 140000 }];

/** A report's photos, live — only while `enabled` (an open dialog). [] until loaded. */
export function useReportPhotos(regionId, week, enabled = true) {
  const key = enabled && regionId && week ? `${regionId}/${week}` : '';
  const [state, setState] = useState({ key: null, photos: [] });
  useEffect(() => {
    if (!key || !db) return undefined;
    return onSnapshot(collection(db, 'regions', regionId, 'reports', week, 'photos'), (snap) => {
      const photos = snap.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => a.id.localeCompare(b.id));
      setState({ key, photos });
    }, (error) => {
      console.error('Firestore subscription error (report photos):', error);
      setState({ key, photos: [] });
    });
  }, [key, regionId, week]);
  return state.key === key ? state.photos : [];
}

/**
 * Add a photo (a File) to a report that already exists. Cloud Storage when the
 * build has a bucket and the upload works; otherwise inline in the photo doc.
 * `taken` = the photos already there (their ids pick the free slot). Resolves with the id used.
 */
export async function addReportPhoto({ regionId, week, uid, file, taken }) {
  const slot = freePhotoSlot(taken);
  if (!slot) throw new Error('A report holds up to 6 photos.');
  const ref = doc(db, 'regions', regionId, 'reports', week, 'photos', slot);
  const base = { by: uid, at: serverTimestamp() };
  if (storageReady()) {
    let path = '';
    try {
      path = await uploadPhotoAt(reportPhotoPath(regionId, week, uid), await compressImage(file, ...STORED_PHOTO));
    } catch (err) {
      console.warn('report photo upload failed, keeping it inline:', err?.code || err?.message || err);
    }
    if (path) {
      try { await setDoc(ref, { ...base, path }); return slot; } catch (err) { deleteStoredPhoto(path); throw err; }
    }
  }
  await setDoc(ref, { ...base, photo: await compressImage(file, ...INLINE_PHOTO) });
  return slot;
}

/** Remove a report photo (and its stored file, when it has one). */
export async function removeReportPhoto({ regionId, week, photo }) {
  await deleteDoc(doc(db, 'regions', regionId, 'reports', week, 'photos', photo.id));
  if (photo.path) deleteStoredPhoto(photo.path);
}

/** Approve a sent report, or send it back with a note (status 'changes'). The head of region is told. */
export async function reviewReport({ regionId, week, uid, status, note }) {
  await updateDoc(doc(db, 'regions', regionId, 'reports', week), {
    status, reviewedBy: uid, reviewedAt: serverTimestamp(), reviewNote: String(note || '').trim().slice(0, 500),
  });
  reportChanged(regionId, week);
}

/** Fire-and-forget: the server refreshes the region's summary and tells the other side (once). */
export function reportChanged(regionId, week) {
  call('regionReportChanged', { regionId, week }).catch((err) => console.warn('regionReportChanged failed:', err?.message || err));
}

/** Turn weekly reports on: the default questions, due Friday, the bot's reminder Thursday 12:00. */
export const startReports = (dept) => updateDeptTools(dept.id, {
  reports: { dueDay: 5, remindDay: 4, remindHour: 12, questions: DEFAULT_QUESTIONS, ...(dept.reports || {}), startedAt: new Date().toISOString() },
});

/** "Remind everyone missing" (leads): { sent, notLinked }. */
export const regionReportRemind = (deptId) => call('regionReportRemind', { deptId });
/** One region: its head of region gets the reminder. Resolves { name }. */
export const regionReportRemindOne = (regionId) => call('regionReportRemindOne', { regionId });

/* ---------- Phase 4: goals ---------- */

/** A region's members goal for a month (n = null to clear). Keeps the 23 latest months. */
export function setRegionGoal(region, month, n) {
  const goals = { ...(region.goals || {}) };
  if (n == null) delete goals[month]; else goals[month] = n;
  const kept = Object.fromEntries(Object.entries(goals).sort(([a], [b]) => b.localeCompare(a)).slice(0, 23));
  return updateRegion(region.id, { goals: kept });
}
