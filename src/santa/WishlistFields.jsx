// Secret Santa (temporary): name + wishlist fields — join, edit my wishlist, the admin's edit.
import { Field } from '../components/ui';

/** Name + wishlist fields, shared by join, "edit my wishlist" and the admin's edit. */
export default function WishlistFields({ value, onChange, error, nameLabel = 'Your name' }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  return (
    <>
      <Field label={nameLabel} required error={error}>
        <input className="form-input" value={value.name} onChange={set('name')} maxLength={60} autoComplete="name" />
      </Field>
      <Field label="What you’d like" optional hint="Hobbies, favourite things, gift ideas — whatever helps your Secret Santa.">
        <textarea className="form-input" rows={3} value={value.likes} onChange={set('likes')} maxLength={400} />
      </Field>
      <Field label="What to avoid" optional hint="Allergies, things you don’t use or already have.">
        <textarea className="form-input" rows={2} value={value.dislikes} onChange={set('dislikes')} maxLength={400} />
      </Field>
      <Field label="Clothes size" optional>
        <input className="form-input" value={value.size} onChange={set('size')} maxLength={40} />
      </Field>
    </>
  );
}

