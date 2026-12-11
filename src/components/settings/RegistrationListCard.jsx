import { useEffect, useMemo, useRef } from 'react';
import { usePeople, useActions } from '../../context/DataContext';
import { useNotify } from '../../context/NotificationContext';
import { CardHeader } from '../ui';
import NameList from './NameList';
import { settingsOptions } from '../../utils/helpers';
import { membersWith, relabel, plural, usageLabel } from '../../utils/settingsLists';

/**
 * Cities or campuses: the choices in the sign-up form (settings/registration).
 * Shows exactly what the form offers — the saved list, nothing guessed from
 * profiles. Renaming relabels the members who have it; removing one that
 * members use asks first (they keep it on their profile, new sign-ups can't
 * pick it), and every removal can be undone.
 *   kind   'cities' | 'branches'   (the settings key)
 *   field  'city' | 'branch'       (the member field)
 *   noun / nouns                   'campus' / 'campuses'
 */
export default function RegistrationListCard({ kind, field, noun, nouns, icon, title, subtitle, placeholder }) {
  const { settings = {}, members = [] } = usePeople();
  const { saveSetting, batchUpdateMembers } = useActions();
  const { notify, confirm, undoable } = useNotify();
  const list = useMemo(() => settingsOptions(settings, kind), [settings, kind]);
  const latest = useRef(list);
  useEffect(() => { latest.current = list; }, [list]);

  const save = async (next) => {
    try {
      await saveSetting('registration', { [kind]: next });
      return true;
    } catch (err) {
      console.error(err);
      notify(`Could not save the ${noun} list. Try again.`, 'error');
      return false;
    }
  };

  const add = async (name) => {
    const ok = await save([...latest.current, name]);
    if (ok) notify(`${name} added to the sign-up form.`, 'success');
    return ok;
  };

  const rename = async (item, name) => {
    if (!(await save(latest.current.map((x) => (x === item.name ? name : x))))) return false;
    const moved = relabel(members, field, item.name, name);
    if (moved.length > 0 && !(await batchUpdateMembers(moved))) return;
    notify(moved.length ? `Renamed to ${name} — ${plural(moved.length, 'profile')} updated.` : `Renamed to ${name}.`, 'success');
  };

  const remove = async (item) => {
    const users = membersWith(members, field, item.name);
    if (users.length > 0 && !(await confirm({
      title: `Remove ${item.name}?`,
      message: `${plural(users.length, 'member')} ${users.length === 1 ? 'has' : 'have'} it on their profile and keep${users.length === 1 ? 's' : ''} it, but new sign-ups won’t be able to choose it. To fix a spelling, rename it instead.`,
      confirmText: 'Remove',
      tone: 'danger',
    }))) return;
    const at = latest.current.indexOf(item.name);
    if (!(await save(latest.current.filter((x) => x !== item.name)))) return;
    undoable.done(`${item.name} removed.`, async () => {
      const now = latest.current;
      if (now.includes(item.name)) return;
      await save([...now.slice(0, at), item.name, ...now.slice(at)]);
    });
  };

  // How many active members have each one ("Not used" when nobody does).
  const items = list.map((name) => ({ key: name, name, sub: usageLabel(membersWith(members, field, name).length, 'member') }));
  const Icon = icon;
  return (
    <div className="ui-card ui-card-lg" style={{ display: 'flex', flexDirection: 'column' }}>
      <CardHeader icon={Icon} subtitle={subtitle}>{title}</CardHeader>
      <NameList noun={noun} placeholder={placeholder} items={items} onAdd={add} onRename={rename} onRemove={remove}
        empty={`No ${nouns} yet — the sign-up form has nothing to choose.`} />
    </div>
  );
}
