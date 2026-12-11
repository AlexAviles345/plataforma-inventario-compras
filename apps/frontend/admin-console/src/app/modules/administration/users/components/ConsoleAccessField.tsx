import type { UseFormRegisterReturn } from 'react-hook-form';
import { MonitorCog } from 'lucide-react';

interface ConsoleAccessFieldProps {
  registration: UseFormRegisterReturn<'consoleAccess'>;
  disabled?: boolean;
}

/**
 * Permiso explícito para entrar a esta consola. Sin él, la cuenta solo usa las
 * apps de sus sistemas y, si es ADMIN, administra ahí los accesos de ese sistema.
 */
export function ConsoleAccessField({
  registration,
  disabled,
}: ConsoleAccessFieldProps) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-4">
      <span className="flex gap-3">
        <MonitorCog
          className="mt-0.5 size-5 shrink-0 text-indigo-600 dark:text-indigo-300"
          aria-hidden="true"
        />
        <span>
          <span className="block text-sm font-medium">Acceso a la consola</span>
          <span className="block text-xs text-muted-foreground">
            Permite entrar a este panel. Sin este acceso, el usuario trabaja
            desde la app de cada sistema asignado.
          </span>
        </span>
      </span>
      <input
        type="checkbox"
        className="size-5 shrink-0 accent-indigo-600"
        disabled={disabled}
        {...registration}
      />
    </label>
  );
}
