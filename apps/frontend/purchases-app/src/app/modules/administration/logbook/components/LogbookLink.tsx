import { ScrollText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { filtersState } from '@shared/hooks/useHistoryParams';
import { useIsLogbookAdmin } from '../hooks/useIsLogbookAdmin';
import { UI } from '../logbook.config';
import { serializeFilters } from '../utils/logbook-filters';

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
