import { useCallback, useEffect, useRef, useState } from 'react';
import { LuImagePlus, LuTrash2 } from 'react-icons/lu';
import Lightbox from '../Lightbox';
import { useNotify } from '../../context/NotificationContext';
import { storedPhotoUrl } from '../../firebase/chatPhotos';
import { addReportPhoto, removeReportPhoto } from '../../firebase/regions';
import { REPORT_PHOTOS_MAX } from '../../utils/regions';

// Photos in a weekly report (since 2026-12-19). Each is its own doc under the
// report (regions/{id}/reports/{week}/photos/p1…p6): a file in Cloud Storage,
// or inline when Storage isn't available. Added and removed at once — not with
// the form's Save — so a photo never waits on the answers.

/** One photo: an inline data URL, or a stored file's URL looked up first. */
function PhotoThumb({ photo, n, onOpen, onRemove, busy }) {
  const [src, setSrc] = useState(photo.photo || '');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (photo.photo || !photo.path) return undefined;
    let live = true;
    storedPhotoUrl(photo.path).then((u) => { if (live) setSrc(u); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [photo.photo, photo.path]);
  return (
    <div className="report-photo">
      {failed
        ? <span className="report-photo-missing">Photo unavailable</span>
        : (
          <button type="button" className="report-photo-open" onClick={() => src && onOpen(src)} disabled={!src} aria-label={`Open photo ${n}`}>
            {src ? <img src={src} alt={`Report photo ${n}`} /> : <span className="report-photo-wait" aria-hidden="true" />}
          </button>
        )}
      {onRemove && (
        <button type="button" className="report-photo-remove" onClick={() => onRemove(photo)} disabled={busy} aria-label={`Remove photo ${n}`}>
          <LuTrash2 size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * The report's photos. With `onEnsureReport` (the head of region's form) it adds
 * and removes them; `onEnsureReport()` saves a draft first when there's no report
 * yet, since photos hang off the report.
 */
export default function ReportPhotos({ region, week, photos, uid, onEnsureReport }) {
  const { notify } = useNotify();
  const fileRef = useRef(null);
  const [open, setOpen] = useState('');
  const [busy, setBusy] = useState(false);
  const closeLightbox = useCallback(() => setOpen(''), []);
  const editable = !!onEnsureReport;
  const room = REPORT_PHOTOS_MAX - photos.length;

  const add = async (files) => {
    const picked = [...(files || [])].filter((f) => String(f.type || '').startsWith('image/'));
    if (!picked.length) { if (files?.length) notify('Only photos can be added here.', 'error'); return; }
    if (picked.length > room) notify(`A report holds up to ${REPORT_PHOTOS_MAX} photos — adding the first ${room}.`, 'info');
    setBusy(true);
    try {
      if (!(await onEnsureReport())) return;
      const taken = [...photos];
      let added = 0;
      for (const file of picked.slice(0, room)) {
        // eslint-disable-next-line no-await-in-loop -- one at a time: each takes the next free slot
        const slot = await addReportPhoto({ regionId: region.id, week, uid, file, taken });
        taken.push({ id: slot });
        added += 1;
      }
      if (added) notify(added === 1 ? 'Photo added.' : `${added} photos added.`, 'success');
    } catch (err) {
      notify(err?.code === 'permission-denied' ? "This report can't take photos any more." : (err?.message || 'Could not add the photo. Try again.'), 'error');
    } finally { setBusy(false); }
  };

  const remove = async (photo) => {
    setBusy(true);
    try {
      await removeReportPhoto({ regionId: region.id, week, photo });
      notify('Photo removed.', 'success');
    } catch (err) {
      notify(err?.code === 'permission-denied' ? "This report's photos can't be changed any more." : 'Could not remove the photo. Try again.', 'error');
    } finally { setBusy(false); }
  };

  if (!editable && photos.length === 0) return null;
  return (
    <div className="report-photos">
      {photos.length > 0 && (
        <div className="report-photo-grid">
          {photos.map((p, i) => <PhotoThumb key={p.id} photo={p} n={i + 1} onOpen={setOpen} onRemove={editable ? remove : null} busy={busy} />)}
        </div>
      )}
      {editable && (
        <>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden data-testid="report-photo-input"
            onChange={(e) => { const f = e.target.files; add(f).finally(() => { e.target.value = ''; }); }} />
          <button type="button" className="btn-secondary" onClick={() => fileRef.current?.click()} disabled={busy || room <= 0}>
            <LuImagePlus aria-hidden="true" /> {busy ? 'Adding…' : room <= 0 ? `${REPORT_PHOTOS_MAX} photos — the most` : 'Add photos'}
          </button>
        </>
      )}
      {open && <Lightbox src={open} alt="Report photo, full size" onClose={closeLightbox} />}
    </div>
  );
}
