import { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { LuX } from 'react-icons/lu';

/**
 * The app's dialog. `subtitle` sits under the title; `size="lg"` widens it for
 * long forms. On phones it becomes a sheet that slides up from the bottom.
 * Rendered into <body> (a portal): drawn inside the page, an ancestor that
 * makes its own stacking layer (e.g. the profile banner) trapped the backdrop
 * under the side menu, which stayed sharp and clickable.
 */
export default function Modal({ isOpen, onClose, title, subtitle, size, children }) {
  const [visible, setVisible] = useState(false);
  const [animating, setAnimating] = useState(false);
  const cachedRef = useRef({ title, subtitle, children });

  if (isOpen) {
    cachedRef.current = { title, subtitle, children };
  }

  useEffect(() => {
    if (isOpen) {
      setVisible(true);
      requestAnimationFrame(() => setAnimating(true));
    } else {
      setAnimating(false);
      const timer = setTimeout(() => setVisible(false), 250);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Close on Escape while open — expected dialog behaviour for keyboard users.
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!visible) return null;

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) onClose?.();
  };

  const dialogTitle = isOpen ? title : cachedRef.current.title;

  return createPortal(
    <div
      className={`modal-overlay${animating ? ' modal-overlay-active' : ''}`}
      onClick={handleOverlayClick}
    >
      <div
        className={`modal-content${size === 'lg' ? ' modal-lg' : ''}${animating ? ' modal-content-active' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={typeof dialogTitle === 'string' ? dialogTitle : undefined}
      >
        <div className="modal-header">
          <div style={{ minWidth: 0 }}>
            <h2>{isOpen ? title : cachedRef.current.title}</h2>
            {(isOpen ? subtitle : cachedRef.current.subtitle) && <p className="modal-subtitle">{isOpen ? subtitle : cachedRef.current.subtitle}</p>}
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Close">
            <LuX />
          </button>
        </div>
        <div className="modal-body">{isOpen ? children : cachedRef.current.children}</div>
      </div>
    </div>,
    document.body,
  );
}
