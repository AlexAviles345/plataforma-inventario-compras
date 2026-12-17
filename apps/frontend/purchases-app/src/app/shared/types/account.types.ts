/** Perfil propio según `GET /api/auth/me`; nunca incluye credenciales. */
export interface Profile {
  id: string;
  email: string;
  givenNames: string;
  firstSurname: string;
  secondSurname: string | null;
  fullName: string;
  phone: string | null;
  jobTitle: string | null;
  employeeNumber: string | null;
  consoleAccess: boolean;
  createdAt: string;
  assignments: { system: string; role: string }[];
}
