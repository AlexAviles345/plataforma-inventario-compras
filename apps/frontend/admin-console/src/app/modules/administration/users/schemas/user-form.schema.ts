import { z } from 'zod';

const emailSchema = z
  .email('Ingresa un correo electrónico válido')
  .trim()
  .max(254, 'El correo no puede exceder 254 caracteres');

const requiredName = (message: string) =>
  z.string().trim().min(1, message).max(100, 'No puede exceder 100 caracteres');

const optionalText = (max: number) =>
  z.string().trim().max(max, `No puede exceder ${max} caracteres`);

/** Mismas reglas que Auth; los opcionales vacíos se envían como null. */
const personFields = {
  givenNames: requiredName('Ingresa el nombre o los nombres'),
  firstSurname: requiredName('Ingresa el primer apellido'),
  secondSurname: optionalText(100),
  phone: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || /^\+?[0-9 ()-]{7,20}$/.test(value),
      'Usa de 7 a 20 dígitos, espacios, paréntesis o guiones y un + inicial',
    ),
  jobTitle: optionalText(100),
  employeeNumber: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || /^[A-Za-z0-9-]{1,30}$/.test(value),
      'Usa hasta 30 letras, dígitos o guiones',
    ),
};

export const PERSON_FIELDS = [
  'givenNames',
  'firstSurname',
  'secondSurname',
  'phone',
  'jobTitle',
  'employeeNumber',
] as const;
export type PersonField = (typeof PERSON_FIELDS)[number];

const assignmentFields = {
  inventoryRole: z.enum(['NONE', 'ADMIN', 'INVENTORY_MANAGER']),
  purchasesRole: z.enum(['NONE', 'ADMIN', 'PURCHASES_AGENT']),
};

const hasAssignment = (value: {
  inventoryRole: string;
  purchasesRole: string;
}) => value.inventoryRole !== 'NONE' || value.purchasesRole !== 'NONE';

const assignmentError = {
  path: ['inventoryRole'],
  message: 'Asigna al menos un sistema al usuario',
};

export const userCreateSchema = z
  .object({
    email: emailSchema,
    ...personFields,
    password: z
      .string()
      .min(12, 'La contraseña inicial debe tener al menos 12 caracteres')
      .max(128, 'La contraseña no puede exceder 128 caracteres'),
    consoleAccess: z.boolean(),
    ...assignmentFields,
  })
  .refine(hasAssignment, assignmentError);

export const userEditSchema = z
  .object({
    userId: z.uuid('El identificador del usuario no es válido'),
    expectedVersion: z
      .number({ error: 'Ingresa la versión conocida' })
      .int('La versión debe ser un entero')
      .positive('La versión debe ser positiva'),
    email: emailSchema,
    ...personFields,
    password: z
      .string()
      .max(128, 'La contraseña no puede exceder 128 caracteres')
      .refine(
        (value) => value.length === 0 || value.length >= 12,
        'La nueva contraseña debe tener al menos 12 caracteres',
      ),
    active: z.boolean(),
    consoleAccess: z.boolean(),
    ...assignmentFields,
  })
  .refine(hasAssignment, assignmentError);

export type UserCreateFormValues = z.infer<typeof userCreateSchema>;
export type UserEditFormValues = z.infer<typeof userEditSchema>;
export type InventoryAssignmentRole = UserCreateFormValues['inventoryRole'];
export type PurchasesAssignmentRole = UserCreateFormValues['purchasesRole'];
