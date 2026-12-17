import { useEffect, useMemo, useRef, useState } from 'react';
import { LuMinus, LuPlus, LuRotateCcw } from 'react-icons/lu';
import { useNotify } from '../../context/NotificationContext';
import { MAP_LIMITS, mapLayout, mapToSave, moveTile, resizeMap, regionMembers } from '../../utils/regions';
import { updateDeptTools } from '../../firebase/regions';

const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/**
 * The head lays out the map (Your department → Regions → Edit map): tap a
 * region, then the spot it should go (a region there swaps with it), or drag it;
 * arrow keys move the picked one. Saved for the whole department as
 * `departments.regionMap`; "Back to the original" saves nothing (null), so the
 * automatic map comes back.
 */
export default function RegionMapEditor({ dept, regions, words, onDone }) {
  const { notify } = useNotify();
  const [layout, setLayout] = useState(() => mapLayout(regions, dept.regionMap));
  const [auto, setAuto] = useState(!dept.regionMap);
  const [picked, setPicked] = useState(null);
  const [said, setSaid] = useState('');
  const [saving, setSaving] = useState(false);
  const refs = useRef(new Map());

  const byPlace = useMemo(() => new Map(layout.cells.map((c) => [`${c.col},${c.row}`, c])), [layout]);
  const spots = useMemo(() => {
    const out = [];
    for (let row = 1; row <= layout.rows; row += 1) for (let col = 1; col <= layout.cols; col += 1) out.push({ col, row, cell: byPlace.get(`${col},${row}`) });
    return out;
  }, [layout, byPlace]);

  // A moved tile keeps the keyboard focus.
  useEffect(() => { if (picked) refs.current.get(picked)?.focus(); }, [layout, picked]);

  const nameOf = (id) => layout.cells.find((c) => c.region.id === id)?.region.name || '';
  const moveTo = (id, col, row) => {
    const next = moveTile(layout, id, col, row);
    if (next === layout) return;
    const other = byPlace.get(`${col},${row}`);
    setLayout(next);
    setAuto(false);
    setSaid(`${nameOf(id)} moved to column ${col}, row ${row}${other ? `; ${other.region.name} took its place` : ''}.`);
  };
  const resize = (cols, rows) => {
    const next = resizeMap(layout, cols, rows);
    if (next === layout) return;
    setLayout(next);
    setAuto(false);
  };
  const tooNarrow = layout.cells.some((c) => c.col === layout.cols) || layout.cols <= MAP_LIMITS.cols[0];
  const tooShort = layout.cells.some((c) => c.row === layout.rows) || layout.rows <= MAP_LIMITS.rows[0];

  const onSpot = (col, row, cell) => {
    if (cell && (!picked || picked === cell.region.id)) { setPicked(picked === cell.region.id ? null : cell.region.id); return; }
    if (picked) moveTo(picked, col, row);
  };
  const onKey = (e, cell) => {
    if (e.key === 'Escape') { setPicked(null); return; }
    const d = KEYS[e.key];
    if (!d || picked !== cell.region.id) return;
    e.preventDefault();
    moveTo(cell.region.id, cell.col + d[0], cell.row + d[1]);
  };

  const save = async () => {
    setSaving(true);
    try {
      await updateDeptTools(dept.id, { regionMap: auto ? null : mapToSave(layout) });
      notify(auto ? 'The map is back to the original.' : 'Map saved for everyone in the department.', 'success');
      onDone();
    } catch (err) {
      notify(err?.message || 'Could not save the map.', 'error');
      setSaving(false);
    }
  };

  return (
    <div>
      <p className="ui-muted" style={{ marginTop: 0 }}>
        Tap a {words.one}, then tap where it should go — a {words.one} already there swaps with it. You can also drag tiles, or pick one and use the arrow keys.
      </p>
      <div className="region-map-tools">
        <Stepper label="Columns" value={layout.cols} onLess={() => resize(layout.cols - 1, layout.rows)} onMore={() => resize(layout.cols + 1, layout.rows)}
          lessOff={tooNarrow} moreOff={layout.cols >= MAP_LIMITS.cols[1]} lessNote="Move tiles out of the last column first" />
        <Stepper label="Rows" value={layout.rows} onLess={() => resize(layout.cols, layout.rows - 1)} onMore={() => resize(layout.cols, layout.rows + 1)}
          lessOff={tooShort} moreOff={layout.rows >= MAP_LIMITS.rows[1]} lessNote="Move tiles out of the last row first" />
        <button type="button" className="ui-pill-btn" disabled={auto} onClick={() => { setLayout(mapLayout(regions, null)); setAuto(true); setPicked(null); setSaid('Back to the original map.'); }}>
          <LuRotateCcw aria-hidden="true" /> Back to the original
        </button>
      </div>

      <div className="region-map is-editing" role="group" aria-label="Edit the map"
        style={{ gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${layout.rows}, auto)` }}>
        {spots.map(({ col, row, cell }) => {
          const drop = {
            onDragOver: (e) => { if (picked) e.preventDefault(); },
            onDrop: (e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain') || picked; if (id) moveTo(id, col, row); },
          };
          if (!cell) {
            return (
              <button key={`${col},${row}`} type="button" className="region-slot" style={{ gridColumn: col, gridRow: row }}
                disabled={!picked} onClick={() => onSpot(col, row, null)} {...drop}
                aria-label={picked ? `Move ${nameOf(picked)} to column ${col}, row ${row}` : `Empty: column ${col}, row ${row}`} />
            );
          }
          const r = cell.region;
          const on = picked === r.id;
          return (
            <button
              key={r.id} ref={(el) => { if (el) refs.current.set(r.id, el); else refs.current.delete(r.id); }}
              type="button" className="region-tile" aria-pressed={on} draggable
              style={{ gridColumn: col, gridRow: row }}
              onClick={() => onSpot(col, row, cell)} onKeyDown={(e) => onKey(e, cell)}
              onDragStart={(e) => { e.dataTransfer.setData('text/plain', r.id); e.dataTransfer.effectAllowed = 'move'; setPicked(r.id); }}
              onDragEnd={() => setPicked(null)}
              {...drop}
            >
              <span className="region-tile-name">{r.name}</span>
              <span className="sr-only">: column {col}, row {row}{on ? ', picked' : ''}</span>
              <b className="region-tile-count" aria-hidden="true">{regionMembers(r).count}</b>
            </button>
          );
        })}
      </div>
      <p className="sr-only" aria-live="polite">{said}</p>

      <div className="ui-form-actions" style={{ marginTop: 14 }}>
        <button type="button" className="btn-secondary" onClick={onDone} disabled={saving}>Cancel</button>
        <button type="button" className="btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save map'}</button>
      </div>
    </div>
  );
}

function Stepper({ label, value, onLess, onMore, lessOff, moreOff, lessNote }) {
  return (
    <span className="region-stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" className="card-action-btn" onClick={onLess} disabled={lessOff} aria-label={`Fewer ${label.toLowerCase()}`} title={lessOff ? lessNote : undefined}><LuMinus aria-hidden="true" /></button>
      <b aria-live="polite">{value}</b>
      <button type="button" className="card-action-btn" onClick={onMore} disabled={moreOff} aria-label={`More ${label.toLowerCase()}`}><LuPlus aria-hidden="true" /></button>
    </span>
  );
}
