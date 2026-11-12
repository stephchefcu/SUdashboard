import Modal from './Modal';
import TagInput from './TagInput';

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
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`${editingItem ? 'Edit' : 'Add'} Member`}>
      <div className="modal-body">
        <div className="form-row">
          <div className="form-group">
            <label>Name *</label>
            <input className="form-input" value={form.name || ''} onChange={(e) => onChange('name', e.target.value)} placeholder="Full name" />
          </div>
          <div className="form-group">
            <label>Role *</label>
            <input className="form-input" value={form.role || ''} onChange={(e) => onChange('role', e.target.value)} placeholder="e.g. Events Officer" />
          </div>
        </div>
        <div className="form-group" style={{ marginBottom: '16px' }}>
          <label>Department *</label>
          <select className="form-select" value={form.department || ''} onChange={(e) => onChange('department', e.target.value)}>
            <option value="">Select department</option>
            {departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
          </select>
        </div>
        <div className="form-row">
          <div className="form-group">
            <label>Email *</label>
            <input className="form-input" type="email" value={form.email || ''} onChange={(e) => onChange('email', e.target.value)} placeholder="email@university.ac.uk" />
          </div>
          <div className="form-group">
            <label>Phone</label>
            <input className="form-input" value={form.phone || ''} onChange={(e) => onChange('phone', e.target.value)} placeholder="+44 7700 ..." />
          </div>
        </div>
        <div className="form-group" style={{ marginBottom: '16px' }}>
          <label>Login Username</label>
          <input className="form-input" value={form.username || ''} onChange={(e) => onChange('username', e.target.value)} placeholder="Login username" />
        </div>
        {/* Section: General Info */}
        <h4 style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '16px 0 12px', fontWeight: 700, letterSpacing: '0.5px' }}>General Information</h4>
        <div className="form-row">
          <div className="form-group">
            <label>Birth Date</label>
            <input className="form-input" type="date" value={form.birthDate || ''} onChange={(e) => onChange('birthDate', e.target.value)} />
          </div>
          <div className="form-group">
            <label>Telegram Username</label>
            <input className="form-input" value={form.telegram || ''} onChange={(e) => onChange('telegram', e.target.value)} placeholder="@username" />
          </div>
        </div>
        <div className="form-row">
          <div className="form-group">
            <label>LinkedIn URL</label>
            <input className="form-input" value={form.linkedin || ''} onChange={(e) => onChange('linkedin', e.target.value)} placeholder="https://linkedin.com/in/..." />
          </div>
          <div className="form-group">
            <label>Instagram URL</label>
            <input className="form-input" value={form.instagram || ''} onChange={(e) => onChange('instagram', e.target.value)} placeholder="https://instagram.com/..." />
          </div>
        </div>
        <div className="form-group" style={{ marginBottom: '12px' }}>
          <label>Profile Picture URL</label>
          <input className="form-input" value={form.avatar || ''} onChange={(e) => onChange('avatar', e.target.value)} placeholder="https://example.com/photo.jpg or data:image/..." />
        </div>

        {/* Section: Job Info */}
        <h4 style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '16px 0 12px', fontWeight: 700, letterSpacing: '0.5px' }}>Job & Assignment Details</h4>
        <div className="form-row">
          <div className="form-group">
            <label>City *</label>
            <select className="form-select" value={form.city || ''} onChange={(e) => onChange('city', e.target.value)}>
              <option value="">Select City</option>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>Branch *</label>
            <select className="form-select" value={form.branch || ''} onChange={(e) => onChange('branch', e.target.value)}>
              <option value="">Select Branch</option>
              {branches.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
        </div>

        {/* Section: Personal Info */}
        <h4 style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', margin: '16px 0 12px', fontWeight: 700, letterSpacing: '0.5px' }}>Academic & Personal Background</h4>
        <div className="form-row">
          <div className="form-group">
            <label>Current School</label>
            <input className="form-input" value={form.currentSchool || ''} onChange={(e) => onChange('currentSchool', e.target.value)} placeholder="High school or college" />
          </div>
          <div className="form-group">
            <label>Dream University</label>
            <input className="form-input" value={form.dreamUniversity || ''} onChange={(e) => onChange('dreamUniversity', e.target.value)} placeholder="Target higher education" />
          </div>
        </div>
        <div className="form-row">
          <div className="form-group">
            <label>Major / Field of Study</label>
            <input className="form-input" value={form.major || ''} onChange={(e) => onChange('major', e.target.value)} placeholder="e.g. Economics" />
          </div>
          <div className="form-group">
            <label>Interests</label>
            <TagInput value={form.interests || []} onChange={(next) => onChange('interests', next)} placeholder="e.g. Coding, Football" />
          </div>
        </div>
        <div className="form-group">
          <label>Skills</label>
          <TagInput value={form.skills || []} onChange={(next) => onChange('skills', next)} placeholder="Leadership, Design, ..." />
        </div>
        <div className="form-group" style={{ marginBottom: '16px' }}>
          <label>Faculty</label>
          <input className="form-input" value={form.faculty || ''} onChange={(e) => onChange('faculty', e.target.value)} placeholder="e.g. Computer Science" />
        </div>
        <div className="form-group">
          <label>Reports To (Member ID)</label>
          <select className="form-select" value={form.reportsTo || ''} onChange={(e) => onChange('reportsTo', e.target.value)}>
            <option value="">None (Top level)</option>
            {members.filter((m) => m.id !== form.id && !reportsToDescendants.has(m.id)).map((m) => <option key={m.id} value={m.id}>{m.name} ({m.role})</option>)}
          </select>
        </div>
        {formError && (
          <p style={{ color: 'var(--danger)', fontSize: '0.82rem', fontWeight: 600, margin: '0 0 10px', textAlign: 'right' }}>{formError}</p>
        )}
        <div className="form-actions">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={onSave}>
            {editingItem ? 'Save Changes' : 'Add Member'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
