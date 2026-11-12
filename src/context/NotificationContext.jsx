import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { LuCircleCheck, LuCircleX, LuInfo, LuTriangleAlert } from 'react-icons/lu';

// App-wide notifications: replaces native alert/confirm/prompt with styled,
// on-brand toasts and dialogs. Consume via useNotify():
//   const { notify, confirm, promptText } = useNotify();
//   notify('Saved', 'success');
//   if (await confirm({ title: 'Delete?', tone: 'danger' })) { ... }
//   const reason = await promptText({ title: 'Reason', multiline: true });
const NotificationContext = createContext(null);

// eslint-disable-next-line react-refresh/only-export-components
export const useNotify = () => {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotify must be used within a NotificationProvider');
  return ctx;
};

const TYPE_STYLES = {
  success: { color: 'var(--success)', Icon: LuCircleCheck },
  error: { color: 'var(--danger)', Icon: LuCircleX },
  warning: { color: 'var(--warning)', Icon: LuTriangleAlert },
  info: { color: 'var(--accent-start)', Icon: LuInfo },
};

let toastSeq = 0;

export function NotificationProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null); // { kind, resolve, ...opts }
  const [promptValue, setPromptValue] = useState('');

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((message, type = 'info', opts = {}) => {
    const id = ++toastSeq;
    const duration = opts.duration ?? 4500;
    setToasts((list) => [...list, { id, message, type }]);
    if (duration > 0) setTimeout(() => dismiss(id), duration);
    return id;
  }, [dismiss]);

  const confirm = useCallback((opts = {}) => new Promise((resolve) => {
    setDialog({ kind: 'confirm', resolve, ...opts });
  }), []);

  const promptText = useCallback((opts = {}) => {
    setPromptValue(opts.defaultValue || '');
    return new Promise((resolve) => {
      setDialog({ kind: 'prompt', resolve, ...opts });
    });
  }, []);

  const settle = (result) => {
    if (dialog?.resolve) dialog.resolve(result);
    setDialog(null);
  };

  // Escape cancels the confirm/prompt dialog (dialog behaviour for keyboard users).
  useEffect(() => {
    if (!dialog) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') settle(dialog.kind === 'prompt' ? null : false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialog]);

  const danger = dialog?.tone === 'danger';

  return (
    <NotificationContext.Provider value={{ notify, dismiss, confirm, promptText }}>
      {children}

      {/* Toast stack */}
      <div style={{ position: 'fixed', top: '20px', right: '20px', zIndex: 3000, display: 'flex', flexDirection: 'column', gap: '10px', pointerEvents: 'none', maxWidth: 'min(92vw, 380px)' }}>
        {toasts.map(({ id, message, type }) => {
          const { color, Icon } = TYPE_STYLES[type] || TYPE_STYLES.info;
          return (
            <div
              key={id}
              role="status"
              style={{
                pointerEvents: 'auto',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                background: 'var(--bg-card)',
                borderRadius: '12px',
                border: '1px solid var(--border-subtle)',
                borderLeft: `4px solid ${color}`,
                padding: '12px 14px',
                boxShadow: '0 10px 30px rgba(0,0,0,0.16)',
                animation: 'fadeInDown 0.25s ease',
              }}
            >
              <span style={{ color, flexShrink: 0, display: 'inline-flex', marginTop: '1px' }}><Icon size={18} /></span>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-primary)', fontWeight: 500, lineHeight: 1.4, flex: 1 }}>{message}</span>
              <button
                onClick={() => dismiss(id)}
                aria-label="Dismiss"
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0, display: 'inline-flex', flexShrink: 0 }}
              >
                <LuCircleX size={15} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Confirm / prompt dialog */}
      {dialog && (
        <div className="modal-overlay modal-overlay-active" onClick={() => settle(dialog.kind === 'prompt' ? null : false)}>
          <div className="modal-content modal-content-active" style={{ maxWidth: '440px' }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={dialog.title || (dialog.kind === 'prompt' ? 'Enter details' : 'Please confirm')}>
            <div className="modal-header">
              <h2>{dialog.title || (dialog.kind === 'prompt' ? 'Enter details' : 'Please confirm')}</h2>
              <button className="modal-close" onClick={() => settle(dialog.kind === 'prompt' ? null : false)} aria-label="Close">
                <LuCircleX />
              </button>
            </div>
            <div className="modal-body">
              {dialog.message && (
                <p style={{ margin: '0 0 14px', fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{dialog.message}</p>
              )}

              {dialog.kind === 'prompt' && (
                dialog.multiline ? (
                  <textarea
                    className="form-input"
                    autoFocus
                    rows={3}
                    value={promptValue}
                    placeholder={dialog.placeholder || ''}
                    onChange={(e) => setPromptValue(e.target.value)}
                    style={{ width: '100%', resize: 'vertical' }}
                  />
                ) : (
                  <input
                    className="form-input"
                    autoFocus
                    value={promptValue}
                    placeholder={dialog.placeholder || ''}
                    onChange={(e) => setPromptValue(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') settle(promptValue); }}
                    style={{ width: '100%' }}
                  />
                )
              )}

              <div className="form-actions" style={{ marginTop: '18px', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button className="btn-secondary" onClick={() => settle(dialog.kind === 'prompt' ? null : false)}>
                  {dialog.cancelText || 'Cancel'}
                </button>
                <button
                  className="btn-primary"
                  onClick={() => settle(dialog.kind === 'prompt' ? promptValue : true)}
                  style={danger ? { background: 'var(--danger-solid)', borderColor: 'var(--danger-solid)', color: '#fff' } : undefined}
                >
                  {dialog.confirmText || (dialog.kind === 'prompt' ? 'Submit' : 'Confirm')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </NotificationContext.Provider>
  );
}
