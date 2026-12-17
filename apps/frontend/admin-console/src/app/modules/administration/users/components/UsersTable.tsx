import {
  Eye,
  MonitorCog,
  Pencil,
  ShieldCheck,
  UserRoundX,
  type LucideIcon,
} from 'lucide-react';

import { Link } from 'react-router-dom';

import { Badge } from '@shared/components/ui/badge';
import { Button } from '@shared/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@shared/components/ui/table';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@shared/components/ui/tooltip';
import { formatUtcDateTime } from '@shared/utils/date-utc.util';

import type { AdminUser } from '../types/users-admin.types';
import { userDetailPath, userEditPath } from '../users-routes';

const ROLE_LABELS = {
  ADMIN: 'Administrador',
  INVENTORY_MANAGER: 'Gestor de inventario',
  PURCHASES_AGENT: 'Agente de compras',
} as const;

const SYSTEM_LABELS = {
  INVENTORY: 'Inventario',
  PURCHASES: 'Compras',
} as const;

export function UsersTable({ users }: { users: AdminUser[] }) {
  return (
    <TooltipProvider delayDuration={300}>
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Usuario</TableHead>
                <TableHead>Permisos</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Actualizado</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell>
                    <Link
                      to={userDetailPath(user.id)}
                      className="font-medium underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
                    >
                      {user.fullName}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {user.email}
                    </p>
                    {user.jobTitle && (
                      <p className="text-xs text-muted-foreground">
                        {user.jobTitle}
                      </p>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex min-w-52 flex-wrap gap-1.5">
                      {user.assignments.map((assignment) => (
                        <Badge key={assignment.system} variant="secondary">
                          {SYSTEM_LABELS[assignment.system] ??
                            assignment.system}{' '}
                          · {ROLE_LABELS[assignment.role]}
                        </Badge>
                      ))}
                      {user.consoleAccess && (
                        <Badge className="bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
                          <MonitorCog /> Consola
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {user.active ? (
                      <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                        <ShieldCheck /> Activo
                      </Badge>
                    ) : (
                      <Badge variant="secondary">
                        <UserRoundX /> Inactivo
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                    {formatUtcDateTime(user.updatedAt)}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <IconLink
                        to={userDetailPath(user.id)}
                        icon={Eye}
                        label="Ver detalle"
                        ariaLabel={`Ver el detalle de ${user.fullName}`}
                      />
                      <IconLink
                        to={userEditPath(user.id)}
                        icon={Pencil}
                        label="Editar"
                        ariaLabel={`Editar a ${user.fullName}`}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </TooltipProvider>
  );
}

/** Acción de la fila solo con ícono; su nombre aparece al pasar el cursor. */
function IconLink({
  to,
  icon: Icon,
  label,
  ariaLabel,
}: {
  to: string;
  icon: LucideIcon;
  label: string;
  ariaLabel: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button asChild variant="ghost" size="icon">
          <Link to={to} aria-label={ariaLabel}>
            <Icon />
          </Link>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
