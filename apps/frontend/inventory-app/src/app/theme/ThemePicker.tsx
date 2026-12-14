import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';

import { THEME_OPTIONS, type ThemePreference } from './theme-store';

const ICONS: Record<ThemePreference, LucideIcon> = {
  light: Sun,
  dark: Moon,
  system: Monitor,
};

interface ThemePickerProps {
  value: ThemePreference;
  onChange: (theme: ThemePreference) => void;
  saveFailed?: boolean;
}

export function ThemePicker({ value, onChange, saveFailed }: ThemePickerProps) {
  return (
    <fieldset>
      <legend className="mb-1 font-semibold">Tema</legend>
      <p className="mb-3 text-sm text-muted">
        Solo cambia Inventario y se guarda en tu cuenta.
      </p>
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-canvas p-1">
        {THEME_OPTIONS.map((option) => {
          const Icon = ICONS[option.value];
          return (
            <label
              key={option.value}
              className="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-2 py-1.5 text-center text-xs font-semibold text-muted transition hover:text-ink has-checked:bg-surface has-checked:text-brand-strong has-checked:shadow-sm has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#b47715] sm:text-sm"
            >
              <input
                type="radio"
                name="inventory-theme"
                value={option.value}
                checked={value === option.value}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              {option.label}
            </label>
          );
        })}
      </div>
      {saveFailed && (
        <p role="status" className="mt-2 text-sm text-warning">
          No se pudo guardar en tu cuenta; se aplicó solo en este equipo.
        </p>
      )}
    </fieldset>
  );
}
