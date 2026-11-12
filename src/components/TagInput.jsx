import { useState } from 'react';

/**
 * TagInput — collect a list of short values (skills, interests, etc.).
 * Type a value, press Enter or click "Add", and it appears as a removable
 * chip below the input. Value is always an array of strings.
 *
 * Props:
 *  - value:      string[]  current tags
 *  - onChange:   (next: string[]) => void
 *  - placeholder String     input placeholder
 *  - error       boolean     apply the error border
 *  - inputClassName          class for the text input (defaults to form-input)
 */
export default function TagInput({
  value = [],
  onChange,
  placeholder = 'Type and press Add',
  error = false,
  inputClassName = 'form-input',
}) {
  const [draft, setDraft] = useState('');
  const tags = Array.isArray(value) ? value : [];

  const addTag = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    // Case-insensitive de-dupe so "Coding" and "coding" don't both land.
    const exists = tags.some((t) => t.toLowerCase() === trimmed.toLowerCase());
    if (!exists) onChange([...tags, trimmed]);
    setDraft('');
  };

  const removeTag = (index) => {
    onChange(tags.filter((_, i) => i !== index));
  };

  const handleKeyDown = (e) => {
    // Tags are added/removed only via the "+ Add" and "×" buttons — Enter and
    // Backspace no longer add or delete. We still swallow Enter so pressing it
    // while typing a tag doesn't submit the surrounding form.
    if (e.key === 'Enter') {
      e.preventDefault();
    }
  };

  return (
    <div style={{ minWidth: 0, maxWidth: '100%' }}>
      <div style={{ display: 'flex', gap: '8px' }}>
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`${inputClassName} ${error ? 'input-error' : ''}`}
          style={{ margin: 0, flex: 1, minWidth: 0 }}
        />
        <button
          type="button"
          onClick={addTag}
          disabled={!draft.trim()}
          style={{
            flexShrink: 0,
            padding: '0 16px',
            borderRadius: '10px',
            border: 'none',
            background: draft.trim() ? 'var(--accent-start)' : 'var(--border-subtle)',
            color: draft.trim() ? '#ffffff' : 'var(--text-muted)',
            fontWeight: 700,
            fontSize: '0.85rem',
            cursor: draft.trim() ? 'pointer' : 'not-allowed',
            transition: 'background 0.15s',
            whiteSpace: 'nowrap',
          }}
        >
          + Add
        </button>
      </div>

      {tags.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px', minWidth: 0 }}>
          {tags.map((tag, idx) => (
            <span
              key={`${tag}-${idx}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 8px 5px 12px',
                borderRadius: '999px',
                background: 'var(--accent-soft)',
                color: 'var(--accent-start)',
                border: '1px solid var(--accent-soft-border)',
                fontSize: '0.8rem',
                fontWeight: 600,
                maxWidth: '100%',
                overflowWrap: 'anywhere',
              }}
            >
              {tag}
              <button
                type="button"
                onClick={() => removeTag(idx)}
                aria-label={`Remove ${tag}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '18px',
                  height: '18px',
                  borderRadius: '50%',
                  border: 'none',
                  background: 'var(--accent-soft)',
                  color: 'var(--accent-start)',
                  cursor: 'pointer',
                  fontSize: '0.9rem',
                  lineHeight: 1,
                  padding: 0,
                }}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
