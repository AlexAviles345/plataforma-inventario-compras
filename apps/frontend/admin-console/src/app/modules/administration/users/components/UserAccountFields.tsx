import { useState } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import { Eye, EyeOff } from 'lucide-react';

import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';

interface FieldProps {
  registration: UseFormRegisterReturn;
  error?: string;
}

interface UserAccountFieldsProps {
  idPrefix: string;
  email: FieldProps;
  displayName: FieldProps;
  password: FieldProps & {
    label: string;
    hint: string;
    placeholder?: string;
  };
  disabled?: boolean;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  );
}

/** Correo, nombre visible y contraseña: comunes al alta y a la edición. */
export function UserAccountFields({
  idPrefix,
  email,
  displayName,
  password,
  disabled,
}: UserAccountFieldsProps) {
  const [showPassword, setShowPassword] = useState(false);
  const ids = {
    email: `${idPrefix}Email`,
    displayName: `${idPrefix}DisplayName`,
    password: `${idPrefix}Password`,
  };

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor={ids.email}>Correo</Label>
        <Input
          id={ids.email}
          type="email"
          autoComplete="off"
          disabled={disabled}
          aria-invalid={Boolean(email.error)}
          aria-describedby={email.error ? `${ids.email}-error` : undefined}
          {...email.registration}
        />
        <FieldError id={`${ids.email}-error`} message={email.error} />
      </div>
      <div className="space-y-2">
        <Label htmlFor={ids.displayName}>Nombre visible</Label>
        <Input
          id={ids.displayName}
          maxLength={200}
          disabled={disabled}
          aria-invalid={Boolean(displayName.error)}
          aria-describedby={
            displayName.error ? `${ids.displayName}-error` : undefined
          }
          {...displayName.registration}
        />
        <FieldError
          id={`${ids.displayName}-error`}
          message={displayName.error}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={ids.password}>{password.label}</Label>
        <div className="relative">
          <Input
            id={ids.password}
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder={password.placeholder}
            maxLength={128}
            disabled={disabled}
            className="pr-10"
            aria-invalid={Boolean(password.error)}
            aria-describedby={`${ids.password}-hint`}
            {...password.registration}
          />
          <button
            type="button"
            onClick={() => setShowPassword((visible) => !visible)}
            className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground focus:outline-none disabled:opacity-50"
            aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
            disabled={disabled}
          >
            {showPassword ? (
              <EyeOff className="size-4" aria-hidden="true" />
            ) : (
              <Eye className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
        <p
          id={`${ids.password}-hint`}
          className={
            password.error
              ? 'text-sm text-destructive'
              : 'text-xs text-muted-foreground'
          }
        >
          {password.error ?? password.hint}
        </p>
      </div>
    </div>
  );
}
