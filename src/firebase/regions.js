/**
 * "Your department" — regions: reads, writes and callables. The rules decide
 * who may do what (firestore.rules: regions, departments); the counts on a
 * region come only from the server (functions/regionsIo.js).
 */
import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, where, writeBatch, updateDoc, deleteDoc, setDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from './config';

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

/** name / order / managerId / headId only — the rules refuse anything else. */
export function updateRegion(id, patch) {
  return updateDoc(doc(db, 'regions', id), { ...patch, updatedAt: now() });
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
