import { LuLayoutTemplate, LuTrash2 } from 'react-icons/lu';
import { usePeople, useActions } from '../../context/DataContext';
import { useNotify } from '../../context/NotificationContext';
import { CardHeader } from '../ui';
import { templateSummary } from '../../utils/templates';

/** Settings → Project templates: made from a project ("Save as template"), removed here. */
export default function TemplatesCard() {
  const { templates = [] } = usePeople();
  const { deleteTemplate } = useActions();
  const { notify, confirm } = useNotify();

  const remove = async (t) => {
    if (!(await confirm({ title: 'Delete this template?', message: `“${t.name}” won't be offered for new projects any more. Projects already created from it are not affected.`, confirmText: 'Delete', tone: 'danger' }))) return;
    try { await deleteTemplate(t); notify('Template deleted.', 'success'); } catch { notify('Could not delete the template.', 'error'); }
  };

  return (
    <div className="ui-card ui-card-lg" style={{ display: 'flex', flexDirection: 'column' }}>
      <CardHeader icon={LuLayoutTemplate} subtitle={<>To add one: open a project → “Save as template”</>}>Project templates</CardHeader>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '420px', overflowY: 'auto' }}>
        {templates.map((t) => (
          <div key={t.id} className="ui-list-item">
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)' }}>{t.name}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{templateSummary(t)}</div>
            </div>
            <button type="button" className="card-action-btn hover-danger" title="Delete template" aria-label={`Delete template ${t.name}`} onClick={() => remove(t)}>
              <LuTrash2 size={15} />
            </button>
          </div>
        ))}
        {templates.length === 0 && <div className="ui-empty">No templates yet.</div>}
      </div>
    </div>
  );
}
