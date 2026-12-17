import { fullFormats } from 'ajv-formats/dist/formats';
import {
  ROLES_BY_SYSTEM,
  SYSTEM_CODES,
  type Role,
  type SystemCode,
} from '../../../common/access-matrix';
import {
  AuthDomainError,
  ErrorCode,
  type ErrorDetail,
} from '../../../common/errors/errors';
import { COMMON_PASSWORDS } from './common-passwords';

/**
 * Reglas de dominio de usuarios. Se aplican en el servicio (no solo en los DTO)
 * porque también las usa el bootstrap por CLI, y coinciden con los CHECK de la
 * base y con el JSON Schema de `UserCreated`/`UserUpdated`.
 */

export const EMAIL_MAX_LENGTH = 254;
export const PERSON_NAME_MAX_LENGTH = 100;
export const PHONE_MAX_LENGTH = 20;
export const JOB_TITLE_MAX_LENGTH = 100;
export const EMPLOYEE_NUMBER_MAX_LENGTH = 30;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/** Mismo formato `email` que valida ajv al construir el evento. */
const EMAIL_FORMAT = fullFormats.email as RegExp;

export interface AssignmentInput {
  system: string;
  role: string;
}

export interface Assignment {
  system: SystemCode;
  role: Role;
}

/** Longitud en caracteres Unicode, igual que `char_length` de PostgreSQL. */
const length = (value: string) => [...value].length;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function emailViolations(email: string, field = 'email'): ErrorDetail[] {
  if (length(email) > EMAIL_MAX_LENGTH)
    return [
      {
        field,
        code: 'INVALID_LENGTH',
        message: `Debe tener como máximo ${EMAIL_MAX_LENGTH} caracteres`,
      },
    ];
  if (!EMAIL_FORMAT.test(email))
    return [
      { field, code: 'INVALID_EMAIL', message: 'Debe ser un email válido' },
    ];
  return [];
}

/** Datos de la persona. Los opcionales son `null` cuando no se capturan. */
export interface PersonFields {
  givenNames: string;
  firstSurname: string;
  secondSurname: string | null;
  phone: string | null;
  jobTitle: string | null;
  employeeNumber: string | null;
}

/**
 * Entrada de los datos de la persona: un campo omitido se conserva y, en los
 * opcionales, `null` o una cadena vacía lo borran.
 */
export type PersonInput = { [K in keyof PersonFields]?: string | null };

export const PERSON_FIELDS = [
  'givenNames',
  'firstSurname',
  'secondSurname',
  'phone',
  'jobTitle',
  'employeeNumber',
] as const satisfies readonly (keyof PersonFields)[];

/** Campos de la persona que viajan en el evento público. */
export const PUBLIC_PERSON_FIELDS = [
  'givenNames',
  'firstSurname',
  'secondSurname',
] as const satisfies readonly (keyof PersonFields)[];

/** Dígitos, espacios, paréntesis y guiones, con un `+` inicial opcional. */
const PHONE_PATTERN = /^\+?[0-9 ()-]{7,20}$/;
const EMPLOYEE_NUMBER_PATTERN = /^[A-Z0-9-]{1,30}$/;

/** Recorta y deja un solo espacio entre palabras. */
const collapseSpaces = (raw: string) => raw.trim().replace(/\s+/gu, ' ');

const lengthViolation = (field: string, max: number): ErrorDetail => ({
  field,
  code: 'INVALID_LENGTH',
  message: `Debe tener entre 1 y ${max} caracteres`,
});

/** Nombre(s), primer apellido y segundo apellido, separados por un espacio. */
export function fullName(
  person: Pick<PersonFields, 'givenNames' | 'firstSurname' | 'secondSurname'>,
): string {
  return [person.givenNames, person.firstSurname, person.secondSurname]
    .filter(Boolean)
    .join(' ');
}

/**
 * Normaliza y valida los datos de la persona presentes en `input`. Con
 * `required`, nombre(s) y primer apellido son obligatorios (alta); sin él, solo
 * se devuelven los campos que vienen en la solicitud (edición).
 */
export function normalizePerson(
  input: PersonInput,
  options: { required: boolean },
): { person: Partial<PersonFields>; details: ErrorDetail[] } {
  const person: Partial<PersonFields> = {};
  const details: ErrorDetail[] = [];

  for (const field of ['givenNames', 'firstSurname'] as const) {
    const raw = input[field];
    if (raw === undefined && !options.required) continue;
    const value = typeof raw === 'string' ? collapseSpaces(raw) : '';
    const size = length(value);
    if (size < 1 || size > PERSON_NAME_MAX_LENGTH)
      details.push(lengthViolation(field, PERSON_NAME_MAX_LENGTH));
    person[field] = value;
  }

  const optional = (
    field: 'secondSurname' | 'phone' | 'jobTitle' | 'employeeNumber',
    normalize: (raw: string) => string,
    violation: (value: string) => ErrorDetail | null,
  ) => {
    const raw = input[field];
    if (raw === undefined) return;
    const value = typeof raw === 'string' ? normalize(raw) : '';
    if (value === '') {
      person[field] = null;
      return;
    }
    const problem = violation(value);
    if (problem) details.push(problem);
    person[field] = value;
  };

  optional('secondSurname', collapseSpaces, (value) =>
    length(value) > PERSON_NAME_MAX_LENGTH
      ? lengthViolation('secondSurname', PERSON_NAME_MAX_LENGTH)
      : null,
  );
  optional('phone', collapseSpaces, (value) =>
    PHONE_PATTERN.test(value)
      ? null
      : {
          field: 'phone',
          code: 'INVALID_PHONE',
          message: `Debe tener de 7 a ${PHONE_MAX_LENGTH} caracteres: dígitos, espacios, paréntesis, guiones y un + inicial`,
        },
  );
  optional('jobTitle', collapseSpaces, (value) =>
    length(value) > JOB_TITLE_MAX_LENGTH
      ? lengthViolation('jobTitle', JOB_TITLE_MAX_LENGTH)
      : null,
  );
  optional(
    'employeeNumber',
    (raw) => raw.trim().toUpperCase(),
    (value) =>
      EMPLOYEE_NUMBER_PATTERN.test(value)
        ? null
        : {
            field: 'employeeNumber',
            code: 'INVALID_EMPLOYEE_NUMBER',
            message: `Debe tener como máximo ${EMPLOYEE_NUMBER_MAX_LENGTH} letras, dígitos o guiones`,
          },
  );

  return { person, details };
}

/**
 * 8 a 128 caracteres, sin recortar espacios, y fuera de la lista de contraseñas
 * comunes. Nunca incluye el valor en el mensaje.
 */
export function passwordViolations(
  password: string,
  field = 'password',
): ErrorDetail[] {
  const size = length(password);
  if (size < PASSWORD_MIN_LENGTH || size > PASSWORD_MAX_LENGTH)
    return [
      {
        field,
        code: 'INVALID_LENGTH',
        message: `Debe tener entre ${PASSWORD_MIN_LENGTH} y ${PASSWORD_MAX_LENGTH} caracteres`,
      },
    ];
  const lowered = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lowered) || /^(.)\1*$/su.test(password))
    return [
      {
        field,
        code: 'COMMON_PASSWORD',
        message: 'La contraseña es demasiado común; elige otra',
      },
    ];
  return [];
}

/**
 * Valida la matriz rol/sistema y una sola asignación por sistema. Devuelve las
 * asignaciones ordenadas por sistema para que snapshots y comparaciones sean
 * deterministas.
 */
export function validateAssignments(
  input: readonly AssignmentInput[],
  field = 'assignments',
): { assignments: Assignment[]; details: ErrorDetail[] } {
  const details: ErrorDetail[] = [];
  const seen = new Set<string>();
  const assignments: Assignment[] = [];

  input.forEach(({ system, role }, index) => {
    const path = `${field}[${index}]`;
    if (!(SYSTEM_CODES as readonly string[]).includes(system)) {
      details.push({
        field: `${path}.system`,
        code: 'INVALID_SYSTEM',
        message: `Debe ser uno de: ${SYSTEM_CODES.join(', ')}`,
      });
      return;
    }
    const code = system as SystemCode;
    if (seen.has(code)) {
      details.push({
        field: `${path}.system`,
        code: 'DUPLICATE_SYSTEM',
        message: 'Solo se permite una asignación por sistema',
      });
      return;
    }
    seen.add(code);
    if (!(ROLES_BY_SYSTEM[code] as readonly string[]).includes(role)) {
      details.push({
        field: `${path}.role`,
        code: 'ROLE_NOT_ALLOWED_FOR_SYSTEM',
        message: `Para ${code} el rol debe ser uno de: ${ROLES_BY_SYSTEM[code].join(', ')}`,
      });
      return;
    }
    assignments.push({ system: code, role: role as Role });
  });

  return { assignments: sortAssignments(assignments), details };
}

export function sortAssignments(assignments: readonly Assignment[]) {
  return [...assignments].sort((a, b) => a.system.localeCompare(b.system));
}

export function sameAssignments(
  a: readonly Assignment[],
  b: readonly Assignment[],
): boolean {
  const left = sortAssignments(a);
  const right = sortAssignments(b);
  return (
    left.length === right.length &&
    left.every(
      (item, i) =>
        item.system === right[i].system && item.role === right[i].role,
    )
  );
}

export const hasAdminRole = (assignments: readonly Assignment[]) =>
  assignments.some((assignment) => assignment.role === 'ADMIN');

/**
 * Alcance administrativo: sistemas en los que el actor es ADMIN. Un ADMIN de un
 * solo sistema gestiona únicamente las asignaciones de ese sistema y solo
 * modifica los datos de cuenta (email, datos de la persona, contraseña, estado)
 * de usuarios cuyas asignaciones administra por completo; si no, podría tomar
 * el control de cuentas del otro sistema (por ejemplo, restableciendo su
 * contraseña).
 */
export type AdminScope = readonly SystemCode[];

const roleIn = (assignments: readonly Assignment[], system: SystemCode) =>
  assignments.find((item) => item.system === system)?.role;

/**
 * Acceso a la consola de administración: `actor` indica si quien opera lo
 * tiene; `current` y `next`, el valor del usuario afectado antes y después.
 */
export interface ConsoleAccessChange {
  actor: boolean;
  current: boolean;
  next: boolean;
}

/**
 * Para una creación `current` es la lista vacía. Cada usuario tiene como mucho
 * una asignación por sistema, así que basta comparar el rol de cada sistema
 * ajeno al alcance antes y después del cambio. Solo quien entra a la consola
 * otorga o retira ese acceso y cambia la cuenta de otro usuario de consola; si
 * no, un ADMIN de un sistema podría restablecer su contraseña y entrar.
 */
export function adminScopeViolations(input: {
  scope: AdminScope;
  current: readonly Assignment[];
  next: readonly Assignment[];
  accountFieldsChanged: boolean;
  console?: ConsoleAccessChange;
}): ErrorDetail[] {
  const { scope, current, next } = input;
  const foreign = SYSTEM_CODES.filter((system) => !scope.includes(system));
  const details: ErrorDetail[] = foreign
    .filter((system) => roleIn(current, system) !== roleIn(next, system))
    .map((system) => ({
      field: 'assignments',
      code: 'SYSTEM_NOT_ADMINISTERED',
      message: `No administras el sistema ${system}`,
    }));
  const access = input.console ?? {
    actor: false,
    current: false,
    next: false,
  };
  if (access.current !== access.next && !access.actor)
    details.push({
      field: 'consoleAccess',
      code: 'CONSOLE_NOT_ADMINISTERED',
      message:
        'Solo quien tiene acceso a la consola puede otorgarlo o retirarlo',
    });
  const managedElsewhere = foreign.some((system) => roleIn(current, system));
  const protectedConsoleUser = access.current && !access.actor;
  if (input.accountFieldsChanged && (managedElsewhere || protectedConsoleUser))
    details.push({
      field: 'account',
      code: 'USER_OUTSIDE_ADMIN_SCOPE',
      message:
        'Solo quien administra todos los sistemas del usuario y, si entra a la consola, tiene ese acceso puede cambiar su email, sus datos personales, su contraseña o su estado',
    });
  return details;
}

export function throwIfOutsideAdminScope(details: ErrorDetail[]): void {
  if (details.length > 0)
    throw new AuthDomainError(
      403,
      ErrorCode.FORBIDDEN,
      'La operación incluye sistemas que no administras',
      details,
    );
}

export function throwIfInvalid(details: ErrorDetail[]): void {
  if (details.length > 0)
    throw new AuthDomainError(
      400,
      ErrorCode.VALIDATION_ERROR,
      'La solicitud contiene datos inválidos',
      details,
    );
}
