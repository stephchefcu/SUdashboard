import { useState } from 'react';
import { LuFlag, LuHeart, LuTarget, LuCalendarRange, LuPencil, LuCirclePlus, LuCompass } from 'react-icons/lu';
import { Field, FieldRow } from './ui';
import Modal from './Modal';
import SmartCheck from './SmartCheck';
import { aimOf, resultOf, smartCheck, smartFields, targetText } from '../utils/smart';
import { useAims } from '../hooks/useAims';
import { recordResult } from '../utils/recordResult';
import { formatDate } from '../utils/helpers';

/**
 * The goal fields (SMART), shared by the project form and the project page's
 * "Edit goal". `form` holds raw input values; `onChange(field, value)`.
 */
export function SmartFields({ form, onChange, showResult = false }) {
  const aims = useAims();
  // A removed aim reads as none (the select can't show an id it doesn't know).
  const aimId = aimOf(form, aims)?.id || '';
  return (
    <>
      <Field label="What does done look like?" optional>
        <input className="form-input" maxLength={200} value={form.goal || ''} onChange={(e) => onChange('goal', e.target.value)} placeholder="e.g. A freshers’ fair with 20 society stalls" />
      </Field>
      <FieldRow min={140}>
        <Field label="Target" optional>
          <input className="form-input" type="number" min="0" step="any" inputMode="decimal" value={form.targetValue ?? ''} onChange={(e) => onChange('targetValue', e.target.value)} placeholder="e.g. 20" />
        </Field>
        <Field label="What it counts" optional>
          <input className="form-input" maxLength={40} value={form.targetUnit || ''} onChange={(e) => onChange('targetUnit', e.target.value)} placeholder="e.g. stalls, attendees" />
        </Field>
        {showResult && (
          <Field label="Result" optional hint="How many you actually got.">
            <input className="form-input" type="number" min="0" step="any" inputMode="decimal" value={form.actualValue ?? ''} onChange={(e) => onChange('actualValue', e.target.value)} />
          </Field>
        )}
      </FieldRow>
      {aims.length > 0 && (
        <Field label="Which term aim does it serve?" optional>
          <select className="form-select" value={aimId} onChange={(e) => onChange('aimId', e.target.value)}>
            <option value="">None of them</option>
            {aims.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>
      )}
      <Field label="Why it matters" optional>
        <input className="form-input" maxLength={300} value={form.why || ''} onChange={(e) => onChange('why', e.target.value)} placeholder="e.g. New students find societies in their first week" />
      </Field>
      <FieldRow min={140}>
        <Field label="Starts" optional>
          <input className="form-input" type="date" value={form.startDate || ''} onChange={(e) => onChange('startDate', e.target.value)} />
        </Field>
        <Field label="Due date" optional>
          <input className="form-input" type="date" value={form.dueDate || ''} onChange={(e) => onChange('dueDate', e.target.value)} />
        </Field>
      </FieldRow>
    </>
  );
}

const finished = (p) => ['done', 'archived'].includes(String(p?.status || '').toLowerCase());

/**
 * The project page's goal panel: the SMART check, goal, why, target against the
 * result, dates; "Edit goal" and "Add the result" for the project's people.
 */
export default function SmartGoal({ project, canEdit, saveProject, promptText, notify }) {
  const [editing, setEditing] = useState(null);
  const aims = useAims();
  const aim = aimOf(project, aims);
  const target = targetText(project);
  const result = resultOf(project);
  const any = project.goal || project.why || aim || target || project.startDate;
  if (!any && !canEdit) return null;
  const open = smartCheck(project, aims).some((x) => !x.ok);

  const save = async () => {
    const next = { ...project, ...smartFields(editing), dueDate: editing.dueDate || undefined };
    setEditing(null);
    // A new due date is news for the project's people (Telegram); the rest isn't.
    const silent = (editing.dueDate || '') === (project.dueDate || '');
    if (await saveProject(next, { base: project, silent })) notify('Goal saved.', 'success');
  };

  return (
    <section className="smart-goal" aria-label="Goal">
      <div className="smart-goal-foot">
        <SmartCheck project={project} hints={canEdit && open} />
        {canEdit && (
          <button type="button" className="ui-pill-btn" onClick={() => setEditing({ ...project })}>
            <LuPencil aria-hidden="true" /> {any ? 'Edit goal' : 'Set a goal'}
          </button>
        )}
      </div>
      {project.goal && <p className="smart-goal-line"><LuFlag aria-hidden="true" /><span><span className="ui-field-label">Goal</span> {project.goal}</span></p>}
      {aim && <p className="smart-goal-line"><LuCompass aria-hidden="true" /><span><span className="ui-field-label">Term aim</span> {aim.name}</span></p>}
      {project.why && <p className="smart-goal-line"><LuHeart aria-hidden="true" /><span><span className="ui-field-label">Why</span> {project.why}</span></p>}
      {target && !result && <p className="smart-goal-line"><LuTarget aria-hidden="true" /><span><span className="ui-field-label">Target</span> {target}</span></p>}
      {result && (
        <div className="smart-result">
          <p className="smart-goal-line"><LuTarget aria-hidden="true" /><span><span className="ui-field-label">{result.hit ? 'Target hit' : 'Result'}</span> {result.text}</span></p>
          <div className={`smart-result-bar${result.hit ? ' is-hit' : ''}`} role="img" aria-label={`${Math.round(result.share * 100)}% of the target`}>
            <span style={{ width: `${Math.min(100, Math.round(result.share * 100))}%` }} />
          </div>
        </div>
      )}
      {project.startDate && (
        <p className="smart-goal-line"><LuCalendarRange aria-hidden="true" /><span><span className="ui-field-label">Runs</span> {formatDate(project.startDate)}{project.dueDate ? ` → ${formatDate(project.dueDate)}` : ''}</span></p>
      )}
      {canEdit && target && !result && finished(project) && (
        <div>
          <button type="button" className="btn-primary ui-btn-sm" onClick={() => recordResult(project, { promptText, saveProject, notify })}>
            <LuCirclePlus aria-hidden="true" /> Add the result
          </button>
        </div>
      )}

      <Modal isOpen={!!editing} onClose={() => setEditing(null)} title="Goal" subtitle="All optional — the five letters show what’s still open.">
        {editing && (
          <div className="modal-body ui-form">
            <SmartCheck project={editing} hints />
            <SmartFields form={editing} onChange={(f, v) => setEditing((e) => ({ ...e, [f]: v }))} showResult={finished(project) || editing.actualValue !== undefined} />
            <div className="ui-form-actions">
              <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
              <button type="button" className="btn-primary" onClick={save}>Save goal</button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
