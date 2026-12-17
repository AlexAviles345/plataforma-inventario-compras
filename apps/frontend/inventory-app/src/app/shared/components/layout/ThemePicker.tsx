import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';

import {
  THEME_OPTIONS,
  type ThemePreference,
} from '@shared/stores/theme.store';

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
      <legend className="mb-2 font-semibold">Tema</legend>
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-canvas p-1">
        {THEME_OPTIONS.map((option) => {
          const Icon = ICONS[option.value];
          return (
            <label
              key={option.value}
              title={option.label}
              className="flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-center text-[13px] font-semibold text-muted transition hover:text-ink has-checked:bg-surface has-checked:text-brand-strong has-checked:shadow-sm has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#b47715]"
            >
              <input
                type="radio"
                name="inventory-theme"
                value={option.value}
                checked={value === option.value}
                onChange={() => onChange(option.value)}
                aria-label={option.label}
                className="sr-only"
              />
              <Icon aria-hidden="true" className="size-3.5 shrink-0" />
              {option.short ?? option.label}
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
