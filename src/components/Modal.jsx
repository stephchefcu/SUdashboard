import { useEffect, useState, useRef } from 'react';
import { LuX } from 'react-icons/lu';

export default function Modal({ isOpen, onClose, title, children }) {
  const [visible, setVisible] = useState(false);
  const [animating, setAnimating] = useState(false);
  const cachedRef = useRef({ title, children });

  if (isOpen) {
    cachedRef.current = { title, children };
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

  return (
    <div
      className={`modal-overlay${animating ? ' modal-overlay-active' : ''}`}
      onClick={handleOverlayClick}
    >
      <div
        className={`modal-content${animating ? ' modal-content-active' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={typeof dialogTitle === 'string' ? dialogTitle : undefined}
      >
        <div className="modal-header">
          <h2>{isOpen ? title : cachedRef.current.title}</h2>
          <button className="modal-close" onClick={onClose} aria-label="Close">
            <LuX />
          </button>
        </div>
        <div className="modal-body">{isOpen ? children : cachedRef.current.children}</div>
      </div>
    </div>
  );
}
