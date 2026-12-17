import { type Profile } from '@shared/types/account.types';

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrador',
  INVENTORY_MANAGER: 'Gestor de inventario',
  PURCHASES_AGENT: 'Agente de compras',
};

export const roleLabel = (role: string) => ROLE_LABELS[role] ?? role;

/** Iniciales de nombre y primer apellido, para el avatar. */
export function initialsOf(
  profile: Pick<Profile, 'givenNames' | 'firstSurname'> | undefined,
  fallback: string,
): string {
  const letters = profile
    ? `${profile.givenNames.charAt(0)}${profile.firstSurname.charAt(0)}`
    : fallback.charAt(0);
  return letters.toLocaleUpperCase('es-MX');
}

/** «diciembre de 2026»; `null` si la fecha falta o no es válida. */
export function memberSince(iso: string | null | undefined): string | null {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('es-MX', {
    month: 'long',
    year: 'numeric',
  }).format(date);
}
