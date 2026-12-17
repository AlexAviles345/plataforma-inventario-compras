import type { PersonData } from '../types/users.types';

/** Datos de la persona tal como se capturan: los opcionales vacíos son ''. */
export type PersonDraft = Record<keyof PersonData, string>;
export type PersonField = keyof PersonData;

export const PERSON_FIELDS: readonly PersonField[] = [
  'givenNames',
  'firstSurname',
  'secondSurname',
  'phone',
  'jobTitle',
  'employeeNumber',
];

const collapse = (value: string) => value.trim().replace(/\s+/g, ' ');

export function personDraft(user?: PersonData): PersonDraft {
  return {
    givenNames: user?.givenNames ?? '',
    firstSurname: user?.firstSurname ?? '',
    secondSurname: user?.secondSurname ?? '',
    phone: user?.phone ?? '',
    jobTitle: user?.jobTitle ?? '',
    employeeNumber: user?.employeeNumber ?? '',
  };
}

/** Lo que se envía a Auth: espacios normalizados y opcionales vacíos como null. */
export function personPayload(draft: PersonDraft): PersonData {
  const optional = (value: string) => collapse(value) || null;
  return {
    givenNames: collapse(draft.givenNames),
    firstSurname: collapse(draft.firstSurname),
    secondSurname: optional(draft.secondSurname),
    phone: optional(draft.phone),
    jobTitle: optional(draft.jobTitle),
    employeeNumber: optional(draft.employeeNumber)?.toUpperCase() ?? null,
  };
}

/** Solo los datos que cambiaron respecto a la cuenta actual. */
export function changedPerson(
  user: PersonData,
  draft: PersonDraft,
): Partial<PersonData> {
  const next = personPayload(draft);
  return Object.fromEntries(
    PERSON_FIELDS.filter((field) => next[field] !== user[field]).map(
      (field) => [field, next[field]],
    ),
  );
}

/** Nombre completo como lo arma Auth, para la vista previa. */
export function fullNameOf(draft: PersonDraft): string {
  return [draft.givenNames, draft.firstSurname, draft.secondSurname]
    .map(collapse)
    .filter(Boolean)
    .join(' ');
}

/** Mismas reglas que Auth; devuelve el primer problema encontrado. */
export function personError(
  draft: PersonDraft,
): { field: PersonField; message: string } | undefined {
  const value = personPayload(draft);
  if (!value.givenNames)
    return { field: 'givenNames', message: 'Ingresa el nombre o los nombres' };
  if (!value.firstSurname)
    return { field: 'firstSurname', message: 'Ingresa el primer apellido' };
  if (value.phone && !/^\+?[0-9 ()-]{7,20}$/.test(value.phone))
    return {
      field: 'phone',
      message:
        'Usa de 7 a 20 dígitos, espacios, paréntesis o guiones y un + inicial',
    };
  if (value.employeeNumber && !/^[A-Z0-9-]{1,30}$/.test(value.employeeNumber))
    return {
      field: 'employeeNumber',
      message: 'Usa hasta 30 letras, dígitos o guiones',
    };
  return undefined;
}
