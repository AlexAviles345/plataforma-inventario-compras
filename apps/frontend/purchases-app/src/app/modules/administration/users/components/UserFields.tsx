import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { SYSTEM_ROLES, type SystemRole } from '../users.config';
import {
  fullNameOf,
  type PersonDraft,
  type PersonField,
} from '../utils/person-data';

export function FieldMessage({ message }: { message?: string }) {
  return message ? (
    <span className="text-sm text-danger">{message}</span>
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
          className="purchase-field pr-11"
          aria-invalid={Boolean(error)}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-r-lg text-muted hover:text-ink"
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

const PERSON_INPUTS: {
  field: PersonField;
  label: string;
  maxLength: number;
  optional?: boolean;
  wide?: boolean;
  inputMode?: 'tel';
}[] = [
  { field: 'givenNames', label: 'Nombre(s)', maxLength: 100, wide: true },
  { field: 'firstSurname', label: 'Primer apellido', maxLength: 100 },
  {
    field: 'secondSurname',
    label: 'Segundo apellido',
    maxLength: 100,
    optional: true,
  },
  {
    field: 'phone',
    label: 'Teléfono o extensión',
    maxLength: 20,
    optional: true,
    inputMode: 'tel',
  },
  {
    field: 'employeeNumber',
    label: 'Número de empleado',
    maxLength: 30,
    optional: true,
  },
  {
    field: 'jobTitle',
    label: 'Puesto o área',
    maxLength: 100,
    optional: true,
    wide: true,
  },
];

/**
 * Nombre(s), apellidos y datos de contacto laboral. El nombre completo lo arma
 * Auth; aquí solo se muestra cómo quedará.
 */
export function PersonFields({
  idPrefix,
  value,
  onChange,
  errorFor,
}: {
  idPrefix: string;
  value: PersonDraft;
  onChange: (value: PersonDraft) => void;
  errorFor: (field: PersonField) => string | undefined;
}) {
  const fullName = fullNameOf(value);
  return (
    <fieldset className="grid gap-4 sm:grid-cols-2">
      <legend className="sr-only">Datos de la persona</legend>
      {PERSON_INPUTS.map((input) => {
        const id = `${idPrefix}-${input.field}`;
        const error = errorFor(input.field);
        return (
          <div
            key={input.field}
            className={`grid content-start gap-2 text-sm font-medium${input.wide ? ' sm:col-span-2' : ''}`}
          >
            <label htmlFor={id}>
              {input.label}
              {input.optional && (
                <span className="font-normal text-muted"> (opcional)</span>
              )}
            </label>
            <input
              id={id}
              maxLength={input.maxLength}
              autoComplete="off"
              inputMode={input.inputMode}
              className="purchase-field"
              aria-invalid={Boolean(error)}
              value={value[input.field]}
              onChange={(event) =>
                onChange({ ...value, [input.field]: event.target.value })
              }
            />
            <FieldMessage message={error} />
          </div>
        );
      })}
      <p className="text-sm text-muted sm:col-span-2">
        Se mostrará como:{' '}
        <span className="font-medium text-ink">
          {fullName || 'Captura nombre(s) y primer apellido'}
        </span>
      </p>
    </fieldset>
  );
}
