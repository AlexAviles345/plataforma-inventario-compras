import { Monitor, Moon, Palette, Sun, type LucideIcon } from 'lucide-react';

import type { ThemePreference } from '@shared/hooks/useThemePreference';

/** `short` es el texto visible cuando el nombre completo no cabe. */
const OPTIONS: {
  value: ThemePreference;
  label: string;
  short?: string;
  icon: LucideIcon;
}[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Oscuro', icon: Moon },
  {
    value: 'system',
    label: 'Según el sistema',
    short: 'Sistema',
    icon: Monitor,
  },
];

interface ThemePickerProps {
  value: ThemePreference;
  onChange: (theme: ThemePreference) => void;
}

export function ThemePicker({ value, onChange }: ThemePickerProps) {
  return (
    <fieldset>
      <legend className="mb-1 flex items-center gap-2 text-sm font-semibold">
        <Palette className="size-4 text-primary" aria-hidden="true" />
        Tema
      </legend>
      <p className="mb-3 text-sm text-muted-foreground">
        Solo cambia la consola y se guarda en tu cuenta.
      </p>
      <div className="grid grid-cols-3 gap-1 rounded-xl border bg-muted/50 p-1">
        {OPTIONS.map(({ value: option, label, short, icon: Icon }) => (
          <label
            key={option}
            title={label}
            className="flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-center text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground has-checked:bg-background has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
          >
            <input
              type="radio"
              name="console-theme"
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              aria-label={label}
              className="sr-only"
            />
            <Icon aria-hidden="true" className="size-3.5 shrink-0" />
            {short ?? label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
