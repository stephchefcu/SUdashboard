import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { storage } from './config';

/**
 * Chat photos as files in Cloud Storage (since 2026-12-08), instead of data
 * URLs inside the message. A message then carries only `photoPath`
 * (`chats/{projects|events}/{itemId}/{uid}/{random}.jpg`): the rules pin it to
 * the author's own folder under that same chat (firestore.rules
 * isValidNewMessage), storage.rules lets only approved members read and only
 * the author write there.
 *
 * Storage is optional: with no bucket in the build, or when an upload fails
 * (Storage not switched on yet, a network hiccup), the chat sends the photo
 * inline as before. Old messages keep their inline `photo`.
 */

export const storageReady = () => !!storage;

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const randomId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(bytes, (b) => ID_CHARS[b % ID_CHARS.length]).join('');
};

/** Where a new chat photo goes. Pure; mirrors the rules' pattern. */
export const chatPhotoPath = (kind, itemId, uid, id = randomId()) => `chats/${kind}/${itemId}/${uid}/${id}.jpg`;

/** "data:image/jpeg;base64,…" → a Blob (no fetch(): connect-src has no data:). */
export function dataUrlToBlob(dataUrl) {
  const [head, b64 = ''] = String(dataUrl).split(',');
  const type = /^data:([^;]+)/.exec(head)?.[1] || 'image/jpeg';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

const UPLOAD_TIMEOUT_MS = 20000;

/** Upload a JPEG data URL to `path` in Cloud Storage; resolves with the path. Throws if it can't. */
export async function uploadPhotoAt(path, dataUrl) {
  if (!storage) throw new Error('Storage is not configured');
  let timer;
  try {
    await Promise.race([
      uploadBytes(ref(storage, path), dataUrlToBlob(dataUrl), { contentType: 'image/jpeg', cacheControl: 'private, max-age=31536000' }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Upload timed out')), UPLOAD_TIMEOUT_MS); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  return path;
}

/** Upload a photo for a chat; resolves with its path. Throws if it can't. */
export const uploadChatPhoto = (kind, itemId, uid, dataUrl) => uploadPhotoAt(chatPhotoPath(kind, itemId, uid), dataUrl);

/**
 * Where a weekly report's photo goes (since 2026-12-19):
 * `regionReports/{regionId}/{week}/{uid}/{random}.jpg`. Pure; mirrors
 * storage.rules and the photo docs' rule in firestore.rules.
 */
export const reportPhotoPath = (regionId, week, uid, id = randomId()) => `regionReports/${regionId}/${week}/${uid}/${id}.jpg`;

// One download-URL lookup per photo per session.
const urls = new Map();
/** The URL to show a stored photo with (cached). */
export function storedPhotoUrl(path) {
  if (!storage || !path) return Promise.reject(new Error('No photo'));
  if (!urls.has(path)) {
    const p = getDownloadURL(ref(storage, path));
    p.catch(() => urls.delete(path)); // let a later render try again
    urls.set(path, p);
  }
  return urls.get(path);
}

/** Remove a stored photo; quiet if it's already gone or can't be removed. */
export async function deleteStoredPhoto(path) {
  if (!storage || !path) return;
  urls.delete(path);
  try { await deleteObject(ref(storage, path)); } catch (err) {
    if (err?.code !== 'storage/object-not-found') console.warn('photo not removed:', err?.code || err);
  }
}

export const chatPhotoUrl = storedPhotoUrl;
export const deleteChatPhoto = deleteStoredPhoto;
