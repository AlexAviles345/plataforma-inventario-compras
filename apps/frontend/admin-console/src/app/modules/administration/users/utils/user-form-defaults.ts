import type { UserEditFormValues } from '../schemas/user-form.schema';
import type { AdminUser } from '../types/users-admin.types';
import { toPersonFormValues } from './person-data';
import { fromAssignments } from './user-assignments';

export function toEditDefaults(user?: AdminUser): UserEditFormValues {
  return {
    userId: user?.id ?? '',
    expectedVersion: user?.version ?? 1,
    email: user?.email ?? '',
    ...toPersonFormValues(user),
    password: '',
    active: user?.active ?? true,
    consoleAccess: user?.consoleAccess ?? false,
    ...fromAssignments(user),
  };
}
