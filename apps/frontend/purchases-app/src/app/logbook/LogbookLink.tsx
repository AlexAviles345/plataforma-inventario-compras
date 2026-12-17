import { ScrollText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { filtersState } from '@/app/shared/useHistoryParams';
import { useIsLogbookAdmin } from './access';
import { UI } from './config';
import { serializeFilters } from './filters';

/** Abre la bitácora con las operaciones de un registro (solo para el ADMIN). */
export function LogbookLink({ recordId }: { recordId: string }) {
  const isAdmin = useIsLogbookAdmin();
  if (!isAdmin) return null;
  return (
    <Link
      to="/bitacora"
      state={filtersState(
        serializeFilters({ page: 1, period: 'all', recordId }),
      )}
      className={UI.secondary}
    >
      <ScrollText aria-hidden="true" /> Ver en bitácora
    </Link>
  );
}
