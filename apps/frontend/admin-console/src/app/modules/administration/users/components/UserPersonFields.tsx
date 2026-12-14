import type { UseFormRegisterReturn } from 'react-hook-form';

import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';

import type { PersonField } from '../schemas/user-form.schema';

interface FieldProps {
  registration: UseFormRegisterReturn;
  error?: string;
}

interface UserPersonFieldsProps {
  idPrefix: string;
  /** `form.register` del formulario de alta o de edición. */
  register: (field: PersonField) => UseFormRegisterReturn;
  errors: Partial<Record<PersonField, { message?: string }>>;
  /** Nombre completo armado con lo capturado, para la vista previa. */
  fullName: string;
  disabled?: boolean;
}

interface FieldConfig {
  name: PersonField;
  label: string;
  maxLength: number;
  optional?: boolean;
  autoComplete?: string;
  inputMode?: 'tel';
  placeholder?: string;
}

const NAME_FIELDS: FieldConfig[] = [
  {
    name: 'givenNames',
    label: 'Nombre(s)',
    maxLength: 100,
    autoComplete: 'off',
  },
  {
    name: 'firstSurname',
    label: 'Primer apellido',
    maxLength: 100,
    autoComplete: 'off',
  },
  {
    name: 'secondSurname',
    label: 'Segundo apellido',
    maxLength: 100,
    optional: true,
    autoComplete: 'off',
  },
];

const WORK_FIELDS: FieldConfig[] = [
  {
    name: 'phone',
    label: 'Teléfono o extensión',
    maxLength: 20,
    optional: true,
    autoComplete: 'off',
    inputMode: 'tel',
    placeholder: '+52 777 123 4567',
  },
  {
    name: 'jobTitle',
    label: 'Puesto o área',
    maxLength: 100,
    optional: true,
    autoComplete: 'off',
    placeholder: 'Jefa de almacén',
  },
  {
    name: 'employeeNumber',
    label: 'Número de empleado',
    maxLength: 30,
    optional: true,
    autoComplete: 'off',
    placeholder: 'EMP-0042',
  },
];

function PersonInput({
  config,
  field,
  id,
  disabled,
}: {
  config: FieldConfig;
  field: FieldProps;
  id: string;
  disabled?: boolean;
}) {
  const errorId = `${id}-error`;
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        {config.label}
        {config.optional && (
          <span className="font-normal text-muted-foreground">(opcional)</span>
        )}
      </Label>
      <Input
        id={id}
        maxLength={config.maxLength}
        autoComplete={config.autoComplete}
        inputMode={config.inputMode}
        placeholder={config.placeholder}
        disabled={disabled}
        aria-invalid={Boolean(field.error)}
        aria-describedby={field.error ? errorId : undefined}
        {...field.registration}
      />
      {field.error && (
        <p id={errorId} className="text-sm text-destructive">
          {field.error}
        </p>
      )}
    </div>
  );
}

/**
 * Nombre(s), apellidos y datos de contacto laboral. El nombre completo no se
 * captura: Auth lo arma con nombre(s) y apellidos, y aquí se muestra cómo
 * quedará.
 */
export function UserPersonFields({
  idPrefix,
  register,
  errors,
  fullName,
  disabled,
}: UserPersonFieldsProps) {
  const idFor = (name: PersonField) =>
    `${idPrefix}${name.charAt(0).toUpperCase()}${name.slice(1)}`;
  const fieldFor = (name: PersonField): FieldProps => ({
    registration: register(name),
    error: errors[name]?.message,
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        {NAME_FIELDS.map((config) => (
          <PersonInput
            key={config.name}
            config={config}
            field={fieldFor(config.name)}
            id={idFor(config.name)}
            disabled={disabled}
          />
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Se mostrará como:{' '}
        <span className="font-medium text-foreground">
          {fullName || 'Captura nombre(s) y primer apellido'}
        </span>
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        {WORK_FIELDS.map((config) => (
          <PersonInput
            key={config.name}
            config={config}
            field={fieldFor(config.name)}
            id={idFor(config.name)}
            disabled={disabled}
          />
        ))}
      </div>
    </div>
  );
}
