import { useEffect, useRef } from 'react';
import { LuCompass } from 'react-icons/lu';
import { useWork, useActions } from '../../context/DataContext';
import { useNotify } from '../../context/NotificationContext';
import { CardHeader } from '../ui';
import NameList from './NameList';
import { useAims } from '../../hooks/useAims';
import { newAimId } from '../../utils/smart';
import { plural } from '../../utils/settingsLists';

const counted = (p) => p && !['denied', 'cancelled'].includes(String(p.status || '').toLowerCase());

/**
 * The term's aims (settings/aims.list: [{ id, name }]) — what the SU wants this
 * term, e.g. "More first-years at events". A project can say which one it
 * serves (the R in its SMART check). Projects store the id, so a rename needs no
 * other write; removing one that projects use asks first, and Undo puts it back
 * with the same id, so the links return.
 */
export default function AimsCard() {
  const aims = useAims();
  const { projects = [] } = useWork();
  const { saveSetting } = useActions();
  const { notify, confirm, undoable } = useNotify();
  const latest = useRef(aims);
  useEffect(() => { latest.current = aims; }, [aims]);

  const save = async (list) => {
    try {
      await saveSetting('aims', { list });
      return true;
    } catch (err) {
      console.error(err);
      notify('Could not save the aims. Try again.', 'error');
      return false;
    }
  };

  const using = (id) => projects.filter((p) => counted(p) && p.aimId === id).length;

  const add = async (name) => {
    const ok = await save([...latest.current, { id: newAimId(latest.current), name }]);
    if (ok) notify(`“${name}” added. Projects can now say they serve it.`, 'success');
    return ok;
  };

  const rename = async (item, name) => {
    if (!(await save(latest.current.map((a) => (a.id === item.key ? { ...a, name } : a))))) return false;
    notify(`Renamed to “${name}”.`, 'success');
  };

  const remove = async (item) => {
    const n = using(item.key);
    if (n > 0 && !(await confirm({
      title: `Remove “${item.name}”?`,
      message: `${plural(n, 'project')} ${n === 1 ? 'serves' : 'serve'} it. They’ll show no term aim until it’s back. To fix the wording, rename it instead.`,
      confirmText: 'Remove',
      tone: 'danger',
    }))) return;
    const at = latest.current.findIndex((a) => a.id === item.key);
    const gone = latest.current[at];
    if (!gone || !(await save(latest.current.filter((a) => a.id !== item.key)))) return;
    undoable.done(`“${item.name}” removed.`, async () => {
      const now = latest.current;
      if (now.some((a) => a.id === gone.id)) return;
      await save([...now.slice(0, at), gone, ...now.slice(at)]);
    });
  };

  // An aim nobody works on is worth seeing: "No projects yet".
  const items = aims.map((a) => {
    const n = using(a.id);
    return { key: a.id, name: a.name, sub: n ? plural(n, 'project') : 'No projects yet' };
  });
  return (
    <div className="ui-card ui-card-lg" id="term-aims" style={{ display: 'flex', flexDirection: 'column' }}>
      <CardHeader icon={LuCompass} subtitle="What the SU wants this term — projects say which one they serve">Term aims</CardHeader>
      <NameList noun="aim" placeholder="Add an aim (e.g. More first-years at events)…" items={items}
        onAdd={add} onRename={rename} onRemove={remove}
        empty="No aims yet. Add two or three, and projects can say which one they serve." />
    </div>
  );
}
