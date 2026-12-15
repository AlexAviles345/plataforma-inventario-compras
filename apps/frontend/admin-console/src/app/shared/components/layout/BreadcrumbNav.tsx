import { Fragment } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

const segmentLabels: Record<string, string> = {
  dashboard: 'Resumen',
  inventory: 'Inventario',
  products: 'Productos',
  purchases: 'Compras',
  orders: 'Órdenes',
  edit: 'Editar',
  administration: 'Administración',
  users: 'Usuarios',
  logbook: 'Bitácora',
};

/** Sistemas de la pantalla de una operación: `/administration/logbook/compras/42`. */
const logbookSystemLabels: Record<string, string> = {
  usuarios: 'Usuarios y accesos',
  inventario: 'Inventario',
  compras: 'Compras',
};

const newLabels: Record<string, string> = {
  orders: 'Nueva orden',
  users: 'Nuevo usuario',
};

/** Etiqueta según los segmentos anteriores: los ids se nombran por lo que son. */
function describeSegment(
  segment: string,
  parent?: string,
  grandparent?: string,
) {
  if (segment === 'new') {
    return { label: newLabels[parent ?? ''] ?? 'Nuevo', linkable: true };
  }
  if (parent === 'users') return { label: 'Usuario', linkable: true };
  // El sistema de una operación de la bitácora no tiene página propia.
  if (parent === 'logbook') {
    return { label: logbookSystemLabels[segment] ?? segment, linkable: false };
  }
  if (grandparent === 'logbook') return { label: 'Operación', linkable: false };
  return { label: segmentLabels[segment] ?? segment, linkable: true };
}

export function BreadcrumbNav() {
  const { pathname } = useLocation();
  const segments = pathname.split('/').filter(Boolean);

  return (
    <nav aria-label="Migas de pan" className="min-w-0">
      <ol className="flex items-center gap-1 text-sm">
        {segments.map((segment, index) => {
          const path = `/${segments.slice(0, index + 1).join('/')}`;
          const current = index === segments.length - 1;
          const { label, linkable } = describeSegment(
            segment,
            segments[index - 1],
            segments[index - 2],
          );

          return (
            <Fragment key={path}>
              {index > 0 && (
                <ChevronRight
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              )}
              <li className="min-w-0">
                {current ? (
                  <span
                    className="block truncate font-medium"
                    aria-current="page"
                  >
                    {label}
                  </span>
                ) : linkable ? (
                  <Link
                    to={path}
                    className="block truncate text-muted-foreground hover:text-foreground"
                  >
                    {label}
                  </Link>
                ) : (
                  <span className="block truncate text-muted-foreground">
                    {label}
                  </span>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
