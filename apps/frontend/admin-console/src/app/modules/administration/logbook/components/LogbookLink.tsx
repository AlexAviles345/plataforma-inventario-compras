import { ScrollText } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '@shared/components/ui/button';

import { useLogbookSystems } from '../hooks/useLogbook';
import { logbookLink } from '../logbook-routes';
import type { LogbookSystem } from '../types/logbook.types';

/** «Ver en bitácora» para un registro; solo aparece si la sesión puede leerla. */
export function LogbookLink({
  system,
  recordId,
  variant = 'outline',
}: {
  system: LogbookSystem;
  recordId: string;
  variant?: 'outline' | 'ghost';
}) {
  const systems = useLogbookSystems();
  if (!systems.includes(system)) return null;
  const target = logbookLink(system, { recordId });
  return (
    <Button asChild variant={variant}>
      <Link to={target.to} state={target.state}>
        <ScrollText /> Ver en bitácora
      </Link>
    </Button>
  );
}
