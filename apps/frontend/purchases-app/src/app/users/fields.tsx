import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { SYSTEM_ROLES, type SystemRole } from './config';

export function FieldMessage({ message }: { message?: string }) {
  return message ? (
    <span className="text-sm text-red-800">{message}</span>
  ) : null;
}

export function PasswordInput({
  id,
  label,
  value,
  onChange,
  autoComplete = 'new-password',
  hint,
  error,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  hint?: string;
  error?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="grid gap-2 text-sm font-medium">
      <label htmlFor={id}>{label}</label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          maxLength={128}
          className="purchase-field pr-12"
          aria-invalid={Boolean(error)}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-md text-muted hover:text-ink"
          aria-label={visible ? 'Ocultar contraseña' : 'Ver contraseña'}
        >
          {visible ? (
            <EyeOff className="size-4" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
        </button>
      </div>
      {error ? (
        <FieldMessage message={error} />
      ) : (
        hint && <span className="text-xs font-normal text-muted">{hint}</span>
      )}
    </div>
  );
}

export function RoleSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: SystemRole;
  onChange: (role: SystemRole) => void;
}) {
  const current = SYSTEM_ROLES.find((role) => role.value === value);
  return (
    <div className="grid gap-2 text-sm font-medium">
      <label htmlFor={id}>Rol</label>
      <select
        id={id}
        className="purchase-field"
        value={value}
        onChange={(event) => onChange(event.target.value as SystemRole)}
      >
        {SYSTEM_ROLES.map((role) => (
          <option key={role.value} value={role.value}>
            {role.label}
          </option>
        ))}
      </select>
      <span className="text-xs font-normal text-muted">{current?.hint}</span>
    </div>
  );
}
