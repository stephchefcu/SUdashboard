import { useEffect, useRef } from 'react';
import { LuTag } from 'react-icons/lu';
import { usePeople, useWork, useActions, useHistory } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import { generateId } from '../utils/helpers';
import { relabel, plural, usageLabel, sameName } from '../utils/settingsLists';
import { CardHeader } from './ui';
import NameList from './settings/NameList';

/**
 * Settings card: the event types offered in the event form. Renaming a type
 * renames it on every event that uses it; removing one that events use asks
 * first and moves them to "General" — undoable for a few seconds.
 * Old events load only on request (useHistory), and a rename must reach them
 * too, so this card loads them and waits for them before renaming or removing.
 */
export default function EventTypesSettings() {
  const { eventTypes = [] } = usePeople();
  const { events = [] } = useWork();
  const { saveEventType, deleteEventType, batchUpdateEvents } = useActions();
  const { notify, confirm, undoable } = useNotify();
  const historyReady = useHistory();
  const latest = useRef({ events, eventTypes });
  useEffect(() => { latest.current = { events, eventTypes }; }, [events, eventTypes]);

  const using = (name) => events.filter((e) => e && sameName(e.category, name));
  const waitForHistory = () => {
    if (historyReady) return false;
    notify('Still loading past events — try again in a moment.', 'info');
    return true;
  };

  const add = async (name) => {
    const ok = await saveEventType({ id: generateId('et'), name });
    if (ok) notify(`${name} added.`, 'success');
    return ok;
  };

  const rename = async (item, name) => {
    if (waitForHistory()) return false;
    const et = item.type;
    if (!(await saveEventType({ ...et, name }))) return false;
    const moved = relabel(events, 'category', et.name, name);
    if (moved.length > 0 && !(await batchUpdateEvents(moved))) return;
    notify(moved.length ? `Renamed to ${name} — ${plural(moved.length, 'event')} updated.` : `Renamed to ${name}.`, 'success');
  };

  const remove = async (item) => {
    if (waitForHistory()) return;
    const et = item.type;
    const n = using(et.name).length;
    // "General" is where removed types' events go; removing it leaves them untyped.
    const to = sameName(et.name, 'General') ? '' : 'General';
    if (n > 0 && !(await confirm({
      title: `Remove ${et.name}?`,
      message: `${plural(n, 'event')} ${n === 1 ? 'is' : 'are'} “${et.name}”. ${n === 1 ? 'It' : 'They'} will be ${to ? 'moved to “General”' : 'left without a type'}.`,
      confirmText: 'Remove',
      tone: 'danger',
    }))) return;
    const moved = relabel(events, 'category', et.name, to);
    if (moved.length > 0 && !(await batchUpdateEvents(moved))) return;
    if (!(await deleteEventType(et.id))) return;
    undoable.done(`${et.name} removed.`, async () => {
      const now = latest.current;
      if (!now.eventTypes.some((x) => x.id === et.id || sameName(x.name, et.name))) await saveEventType(et);
      const ids = new Set(moved.map((e) => e.id));
      const back = now.events.filter((e) => ids.has(e.id) && (e.category || '') === to).map((e) => ({ ...e, category: et.name }));
      if (back.length > 0) await batchUpdateEvents(back);
    });
  };

  // How many events use each type — once old events have loaded, so the count is right.
  const items = eventTypes.filter((et) => et && et.name).map((et) => ({
    key: et.id, name: et.name, type: et, sub: historyReady ? usageLabel(using(et.name).length, 'event') : undefined,
  }));
  return (
    <div className="ui-card ui-card-lg" style={{ display: 'flex', flexDirection: 'column' }}>
      <CardHeader icon={LuTag} subtitle="Offered in the event form">Event types</CardHeader>
      <NameList noun="event type" placeholder="Add event type (e.g. Social)…" items={items}
        onAdd={add} onRename={rename} onRemove={remove} empty="No event types yet." />
    </div>
  );
}
