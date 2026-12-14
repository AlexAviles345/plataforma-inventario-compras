import type { PersonField } from '../schemas/user-form.schema';
import type { PersonData } from '../types/users-admin.types';

type PersonFormValues = Record<PersonField, string>;

const collapse = (value: string) => value.trim().replace(/\s+/g, ' ');

/** Nombre completo como lo arma Auth: nombre(s) y apellidos capturados. */
export function formatFullName(
  givenNames: string,
  firstSurname: string,
  secondSurname: string,
): string {
  return [givenNames, firstSurname, secondSurname]
    .map(collapse)
    .filter(Boolean)
    .join(' ');
}

/** Valores del formulario a la API: opcionales vacíos como null. */
export function toPersonPayload(values: PersonFormValues): PersonData {
  const optional = (value: string) => collapse(value) || null;
  return {
    givenNames: collapse(values.givenNames),
    firstSurname: collapse(values.firstSurname),
    secondSurname: optional(values.secondSurname),
    phone: optional(values.phone),
    jobTitle: optional(values.jobTitle),
    employeeNumber: optional(values.employeeNumber)?.toUpperCase() ?? null,
  };
}

/** Datos de la API al formulario: null como cadena vacía. */
export function toPersonFormValues(user?: PersonData): PersonFormValues {
  return {
    givenNames: user?.givenNames ?? '',
    firstSurname: user?.firstSurname ?? '',
    secondSurname: user?.secondSurname ?? '',
    phone: user?.phone ?? '',
    jobTitle: user?.jobTitle ?? '',
    employeeNumber: user?.employeeNumber ?? '',
  };
}
