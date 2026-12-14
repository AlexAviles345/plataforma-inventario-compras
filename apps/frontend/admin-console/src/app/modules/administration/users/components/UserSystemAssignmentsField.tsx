import { Boxes, Gauge, ShoppingCart, Users } from 'lucide-react';

import { Badge } from '@shared/components/ui/badge';
import { Label } from '@shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/components/ui/select';

import type { SystemCode } from '@shared/types/auth-session.types';

import type {
  InventoryAssignmentRole,
  PurchasesAssignmentRole,
} from '../schemas/user-form.schema';

const INVENTORY_ROLE_HINTS: Record<InventoryAssignmentRole, string> = {
  NONE: 'No podrá consultar ni operar el inventario.',
  INVENTORY_MANAGER: 'Opera el catálogo de productos y ajustes de stock.',
  ADMIN: 'Control total en inventario y administra las cuentas de inventario.',
};

const PURCHASES_ROLE_HINTS: Record<PurchasesAssignmentRole, string> = {
  NONE: 'No podrá consultar ni operar compras.',
  PURCHASES_AGENT: 'Crea y gestiona únicamente sus propias órdenes de compra.',
  ADMIN:
    'Supervisa órdenes de todos los usuarios y administra las cuentas de compras.',
};

const NOT_ADMINISTERED_HINT =
  'Solo un administrador de este sistema puede cambiar este acceso.';

export function UserSystemAssignmentsField({
  inventoryRole,
  purchasesRole,
  onInventoryRoleChange,
  onPurchasesRoleChange,
  administeredSystems,
  error,
  disabled,
  hideHeading = false,
}: {
  inventoryRole: InventoryAssignmentRole;
  purchasesRole: PurchasesAssignmentRole;
  onInventoryRoleChange: (role: InventoryAssignmentRole) => void;
  onPurchasesRoleChange: (role: PurchasesAssignmentRole) => void;
  /** Sistemas cuyo acceso puede cambiar el administrador actual. */
  administeredSystems: readonly SystemCode[];
  error?: string;
  disabled?: boolean;
  /** Oculta el título visible cuando la sección que lo contiene ya lo muestra. */
  hideHeading?: boolean;
}) {
  const managesInventory = administeredSystems.includes('INVENTORY');
  const managesPurchases = administeredSystems.includes('PURCHASES');
  const hasInventory = inventoryRole !== 'NONE';
  const hasPurchases = purchasesRole !== 'NONE';
  const isAdmin = inventoryRole === 'ADMIN' || purchasesRole === 'ADMIN';
  const hasAnySystem = hasInventory || hasPurchases;

  const sidebarPreview = [
    hasAnySystem && { label: 'Resumen', icon: Gauge },
    hasInventory && { label: 'Productos', icon: Boxes },
    hasPurchases && { label: 'Órdenes de compra', icon: ShoppingCart },
    isAdmin && { label: 'Usuarios', icon: Users },
  ].filter(Boolean);

  return (
    <fieldset className="space-y-3">
      <legend className={hideHeading ? 'sr-only' : 'font-medium'}>
        Permisos por área
      </legend>
      {!hideHeading && (
        <p className="text-xs text-muted-foreground">
          Selecciona el nivel de acceso del usuario en cada área operativa.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2 rounded-xl border p-4">
          <Label className="flex items-center gap-2">
            <Boxes className="size-4 text-teal-600" /> Inventario
          </Label>
          <Select
            value={inventoryRole}
            onValueChange={(value) =>
              onInventoryRoleChange(value as InventoryAssignmentRole)
            }
            disabled={disabled || !managesInventory}
          >
            <SelectTrigger
              className="w-full"
              aria-label="Acceso a Inventario"
              aria-invalid={Boolean(error)}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="NONE">Sin acceso</SelectItem>
              <SelectItem value="INVENTORY_MANAGER">
                Gestor de inventario
              </SelectItem>
              <SelectItem value="ADMIN">Administrador</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-[11px] leading-4 text-muted-foreground">
            {managesInventory
              ? INVENTORY_ROLE_HINTS[inventoryRole]
              : NOT_ADMINISTERED_HINT}
          </p>
        </div>
        <div className="space-y-2 rounded-xl border p-4">
          <Label className="flex items-center gap-2">
            <ShoppingCart className="size-4 text-blue-600" /> Compras
          </Label>
          <Select
            value={purchasesRole}
            onValueChange={(value) =>
              onPurchasesRoleChange(value as PurchasesAssignmentRole)
            }
            disabled={disabled || !managesPurchases}
          >
            <SelectTrigger
              className="w-full"
              aria-label="Acceso a Compras"
              aria-invalid={Boolean(error)}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="NONE">Sin acceso</SelectItem>
              <SelectItem value="PURCHASES_AGENT">Agente de compras</SelectItem>
              <SelectItem value="ADMIN">Administrador</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-[11px] leading-4 text-muted-foreground">
            {managesPurchases
              ? PURCHASES_ROLE_HINTS[purchasesRole]
              : NOT_ADMINISTERED_HINT}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-dashed bg-muted/30 px-3.5 py-2.5">
        <p className="text-xs font-medium text-muted-foreground">
          Módulos habilitados para este usuario:
        </p>
        {sidebarPreview.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {sidebarPreview.map((section) => {
              if (!section) return null;
              const Icon = section.icon;
              return (
                <Badge
                  key={section.label}
                  variant="secondary"
                  className="gap-1.5 px-2 py-0.5 text-xs font-medium"
                >
                  <Icon className="size-3" aria-hidden="true" />
                  {section.label}
                </Badge>
              );
            })}
          </div>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">
            Ninguno — asigna acceso en al menos un área.
          </p>
        )}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
    </fieldset>
  );
}
