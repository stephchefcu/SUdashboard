import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { LuX } from 'react-icons/lu';

/** A shared photo, full size. Esc, the ✕ or a click outside the photo closes it. */
export default function Lightbox({ src, onClose, alt = 'Shared photo, full size' }) {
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
      <img src={src} alt={alt} />
    </div>,
    document.body,
  );
}
