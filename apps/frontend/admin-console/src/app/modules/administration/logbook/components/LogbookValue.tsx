import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';

import { getAdminUser, userQueryKeys } from '@modules/administration/users';

import { formatValue, isProtected } from '../utils/logbook-entries';
import { USER_REFERENCE_FIELDS } from '../utils/logbook-labels';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Valor guardado en la bitácora, legible; los protegidos no se muestran. */
export function LogbookValue({
  field,
  value,
}: {
  field: string;
  value: unknown;
}) {
  if (isProtected(value)) {
    return (
      <span className="inline-flex items-center gap-1 text-muted-foreground">
        <Lock className="size-3.5" /> Protegido
      </span>
    );
  }
  if (
    USER_REFERENCE_FIELDS.has(field) &&
    typeof value === 'string' &&
    UUID_PATTERN.test(value)
  ) {
    return <UserReference id={value} />;
  }
  return <span className="break-words">{formatValue(field, value)}</span>;
}

/** Nombre del usuario que guarda la columna; si no se obtiene, su id. */
function UserReference({ id }: { id: string }) {
  const user = useQuery({
    queryKey: userQueryKeys.detail(id),
    queryFn: () => getAdminUser(id),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  if (!user.data) {
    return <span className="font-mono text-xs break-all">{id}</span>;
  }
  return (
    <span className="break-words" title={id}>
      {user.data.fullName}
      <span className="block text-xs font-normal text-muted-foreground">
        {user.data.email}
      </span>
    </span>
  );
}
