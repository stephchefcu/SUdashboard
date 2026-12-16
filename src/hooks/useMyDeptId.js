import { useSession, usePeople } from '../context/DataContext';
import { deptOf } from '../utils/regions';

/** The member's own department id, to fill a new project's / event's Department with. */
export function useMyDeptId() {
  const { currentUser } = useSession();
  const { departments = [] } = usePeople();
  return deptOf(currentUser, departments)?.id || null;
}
