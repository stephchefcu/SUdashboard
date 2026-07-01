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

  if (!visible) return null;

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) onClose?.();
  };

  return (
    <div
      className={`modal-overlay${animating ? ' modal-overlay-active' : ''}`}
      onClick={handleOverlayClick}
    >
      <div className={`modal-content${animating ? ' modal-content-active' : ''}`}>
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
