import { useRef, useState } from 'react';
import { Tag, X } from 'lucide-react';
import { normalizeTags } from '../domain/notes';
export default function TagsEditor({
  tags,
  onChange,
  disabled,
}: {
  tags: string[];
  onChange: (tags: string[]) => void;
  disabled: boolean;
}) {
  const [draft, setDraft] = useState(''),
    [error, setError] = useState('');
  const text = useRef('');
  const commit = () => {
    if (!text.current.trim()) return;
    try {
      const next = normalizeTags([...tags, ...text.current.split(',')]);
      text.current = '';
      setDraft('');
      setError('');
      onChange(next);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="tags-editor">
      <div className="tag-row">
        <Tag size={14} aria-hidden="true" />
        {tags.map((tag) => (
          <span className="tag-chip" key={tag}>
            {tag}
            <button
              aria-label={`Remove tag ${tag}`}
              disabled={disabled}
              onClick={() => onChange(tags.filter((value) => value !== tag))}
            >
              <X size={12} />
            </button>
          </span>
        ))}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            commit();
          }}
        >
          <input
            aria-label="Add a tag"
            placeholder={tags.length ? 'Add tag…' : 'Add tags…'}
            value={draft}
            disabled={disabled}
            maxLength={256}
            onChange={(event) => {
              text.current = event.target.value;
              setDraft(event.target.value);
              setError('');
            }}
            onBlur={commit}
          />
          {draft.trim() && (
            <button type="submit" disabled={disabled}>
              Add
            </button>
          )}
        </form>
      </div>
      {error && (
        <p role="alert" className="tag-error">
          {error}
        </p>
      )}
    </div>
  );
}
