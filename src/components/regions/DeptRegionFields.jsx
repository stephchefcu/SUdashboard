import { useMemo } from 'react';
import { Field, FieldRow } from '../ui';
import { useSession, usePeople } from '../../context/DataContext';
import { deptOf, hasRegions, unitWords } from '../../utils/regions';
import { useRegions } from '../../firebase/regions';

/**
 * A project's or event's department (deptId) and, when that department has
 * regions, its region (regionId). Both optional. Only the department's own
 * members (and admins) can read its regions, so others see just Department.
 * A region's page lists what names it ("work done" for that region).
 */
export default function DeptRegionFields({ deptId, regionId, onChange }) {
  const { currentUser } = useSession();
  const { departments = [] } = usePeople();
  const dept = departments.find((d) => d?.id === deptId) || null;
  const mine = deptOf(currentUser, departments);
  const canSeeRegions = !!dept && hasRegions(dept) && (currentUser?.isAdmin === true || mine?.id === dept.id);
  const { regions } = useRegions(canSeeRegions ? dept.id : null);
  const words = unitWords(dept);
  const sorted = useMemo(() => [...departments].filter((d) => d?.id && d.name).sort((a, b) => a.name.localeCompare(b.name)), [departments]);

  return (
    <FieldRow min={160}>
      <Field label="Department" optional hint={deptId && deptId === mine?.id ? 'Filled in with yours' : undefined}>
        <select className="form-select" value={deptId || ''} onChange={(e) => onChange({ deptId: e.target.value || null, regionId: null })}>
          <option value="">No department</option>
          {sorted.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </Field>
      {canSeeRegions && (
        <Field label={words.One} optional hint={`Counts as work done for that ${words.one}`}>
          <select className="form-select" value={regionId || ''} onChange={(e) => onChange({ deptId, regionId: e.target.value || null })}>
            <option value="">{`No ${words.one}`}</option>
            {(regions || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            {regionId && regions && !regions.some((r) => r.id === regionId) && <option value={regionId}>(removed)</option>}
          </select>
        </Field>
      )}
    </FieldRow>
  );
}
