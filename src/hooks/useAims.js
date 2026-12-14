import { useMemo } from 'react';
import { usePeople } from '../context/DataContext';
import { aimsList } from '../utils/smart';

/** The term's aims (settings/aims), [{ id, name }] — see aimsList in utils/smart. */
export function useAims() {
  const { settings } = usePeople();
  return useMemo(() => aimsList(settings), [settings]);
}
