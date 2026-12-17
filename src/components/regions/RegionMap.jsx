import { useNavigate } from 'react-router-dom';
import { COLOURS, mapLayout, regionColour, regionMembers } from '../../utils/regions';

// Long names break at a sensible place on narrow tiles.
const soft = (name) => String(name || '').replace(/^(Samar|Kashka|Surkhan|Naman|Tash)(?=[a-z])/, '$1­');

/**
 * The department's regions as tiles: Uzbekistan roughly west to east (or rows
 * for other units), coloured, with the member count. A tile opens the region.
 * `canOpen(region)` — a head of region opens only their own. `custom` is the
 * department's `regionMap` when the head laid the map out by hand.
 */
export default function RegionMap({ regions, base, canOpen = () => true, view = 'status', managers = new Map(), colourOf = regionColour, custom = null }) {
  const navigate = useNavigate();
  const { cells, cols, rows } = mapLayout(regions, custom);
  return (
    <div className="region-map" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, auto)` }}>
      {cells.map(({ region: r, col, row }) => {
        const c = colourOf(r);
        const tone = view === 'status' ? (c ? COLOURS[c.key].tone : 'info') : null;
        const open = canOpen(r);
        const members = regionMembers(r).count;
        const more = `members${c ? `, ${COLOURS[c.key].label}` : ''}`;
        return (
          <button
            key={r.id} type="button" className="region-tile" data-tone={tone || undefined} data-empty={c?.key === 'N' || undefined}
            style={{ gridColumn: col, gridRow: row }} disabled={!open} title={`${r.name}: ${members} ${more}`}
            onClick={() => open && navigate(`${base}/${encodeURIComponent(r.id)}`)}
          >
            {/* The name is read without the soft hyphen; the colour is spoken, not only shown. */}
            <span className="region-tile-name"><span aria-hidden="true">{soft(r.name)}</span><span className="sr-only">{r.name}:</span></span>
            {view === 'manager' && <span className="region-tile-sub">{managers.get(r.managerId) || 'No manager'}</span>}
            <b className="region-tile-count">{members}<span className="sr-only"> {more}</span></b>
          </button>
        );
      })}
    </div>
  );
}
