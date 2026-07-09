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
    if (e.key === 'Enter') {
      // Prevent the parent form from submitting when adding a tag.
      e.preventDefault();
      addTag();
    } else if (e.key === 'Backspace' && !draft && tags.length > 0) {
      removeTag(tags.length - 1);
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
          onBlur={addTag}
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
            background: draft.trim() ? '#9c1b2f' : '#e2e8f0',
            color: draft.trim() ? '#ffffff' : '#94a3b8',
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
                background: '#fdecef',
                color: '#9c1b2f',
                border: '1px solid #f6c9d1',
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
                  background: 'rgba(156, 27, 47, 0.12)',
                  color: '#9c1b2f',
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
