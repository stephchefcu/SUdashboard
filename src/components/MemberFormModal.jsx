import Modal from './Modal';
import TagInput from './TagInput';
import { FormSection, Field, FieldRow, Avatar } from './ui';

/**
 * Add / edit member form modal. Controlled: the parent owns `form` state and the
 * onChange/onSave/onClose handlers. Extracted from Team.jsx to shrink that page.
 *
 * @param {Object} props
 * @param {boolean} props.isOpen
 * @param {() => void} props.onClose
 * @param {?Object} props.editingItem                Non-null when editing (vs adding).
 * @param {Object} props.form                        The working form values.
 * @param {(field: string, value: any) => void} props.onChange
 * @param {() => void} props.onSave
 * @param {string} props.formError
 * @param {{id:string,name:string}[]} props.departments
 * @param {string[]} props.cities
 * @param {string[]} props.branches
 * @param {Object[]} props.members                   For the "Reports To" picker.
 * @param {Set<string>} props.reportsToDescendants   Ids excluded from "Reports To" (cycle-safe).
 */
export default function MemberFormModal({
  isOpen, onClose, editingItem, form, onChange, onSave, formError,
  departments = [], cities = [], branches = [], members = [], reportsToDescendants = new Set(),
}) {
  const val = (k) => ({ value: form[k] || '', onChange: (e) => onChange(k, e.target.value) });
  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg"
      title={editingItem ? `Edit ${form.name || 'member'}` : 'Add a member'}
      subtitle="Fields marked * are required. Sign-in access is given by approving an application, not here.">
      <div className="ui-form">
        <FormSection title="Who">
          <FieldRow>
            <Field label="Full name" required><input className="form-input" {...val('name')} placeholder="Full name" /></Field>
            <Field label="Title / role" required><input className="form-input" {...val('role')} placeholder="e.g. Events officer" /></Field>
          </FieldRow>
          <FieldRow>
            <Field label="Department" required>
              <select className="form-select" {...val('department')}>
                <option value="">Choose a department</option>
                {departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
              </select>
            </Field>
            <Field label="Reports to" hint="Their manager approves their proposals.">
              <select className="form-select" {...val('reportsTo')}>
                <option value="">Nobody — reports to the board</option>
                {members.filter((m) => m.id !== form.id && !reportsToDescendants.has(m.id)).map((m) => <option key={m.id} value={m.id}>{m.name}{m.role ? ` (${m.role})` : ''}</option>)}
              </select>
            </Field>
          </FieldRow>
        </FormSection>

        <FormSection title="Contact">
          <FieldRow>
            <Field label="Email" required><input className="form-input" type="email" {...val('email')} placeholder="name@university.edu" /></Field>
            <Field label="Username" optional><input className="form-input" {...val('username')} placeholder="Login username" autoCapitalize="none" /></Field>
          </FieldRow>
          <FieldRow>
            <Field label="Telegram" optional><input className="form-input" {...val('telegram')} placeholder="@username" autoCapitalize="none" /></Field>
            <Field label="Phone" optional><input className="form-input" type="tel" {...val('phone')} /></Field>
            <Field label="Birthday" optional><input className="form-input" type="date" {...val('birthDate')} /></Field>
          </FieldRow>
        </FormSection>

        <FormSection title="Where">
          <FieldRow>
            <Field label="City" required>
              <select className="form-select" {...val('city')}>
                <option value="">Choose a city</option>
                {cities.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Branch / campus" required>
              <select className="form-select" {...val('branch')}>
                <option value="">Choose a branch</option>
                {branches.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </Field>
          </FieldRow>
        </FormSection>

        <FormSection title="Studies and interests">
          <FieldRow>
            <Field label="School / college" optional><input className="form-input" {...val('currentSchool')} /></Field>
            <Field label="Dream university" optional><input className="form-input" {...val('dreamUniversity')} /></Field>
          </FieldRow>
          <FieldRow>
            <Field label="Major" optional><input className="form-input" {...val('major')} placeholder="e.g. Economics" /></Field>
            <Field label="Faculty" optional><input className="form-input" {...val('faculty')} placeholder="e.g. Business School" /></Field>
          </FieldRow>
          <FieldRow>
            <Field label="Interests" optional><TagInput value={form.interests || []} onChange={(next) => onChange('interests', next)} placeholder="e.g. Coding, Football" /></Field>
            <Field label="Skills" optional><TagInput value={form.skills || []} onChange={(next) => onChange('skills', next)} placeholder="e.g. Design, Leadership" /></Field>
          </FieldRow>
        </FormSection>

        <FormSection title="Photo and links">
          <div className="ui-photo-row">
            <Avatar member={{ name: form.name, avatar: form.avatar }} size={48} />
            <Field label="Photo URL" optional style={{ flex: 1 }}>
              <input className="form-input" {...val('avatar')} placeholder="https://… (members can upload their own photo from their profile)" />
            </Field>
          </div>
          <FieldRow>
            <Field label="LinkedIn" optional><input className="form-input" {...val('linkedin')} placeholder="linkedin.com/in/…" autoCapitalize="none" /></Field>
            <Field label="Instagram" optional><input className="form-input" {...val('instagram')} placeholder="@handle" autoCapitalize="none" /></Field>
          </FieldRow>
        </FormSection>

        <div className="ui-form-actions">
          {formError && <span className="ui-field-error" role="alert" style={{ marginRight: 'auto', alignSelf: 'center', marginTop: 0 }}>{formError}</span>}
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" onClick={onSave}>{editingItem ? 'Save changes' : 'Add member'}</button>
        </div>
      </div>
    </Modal>
  );
}
