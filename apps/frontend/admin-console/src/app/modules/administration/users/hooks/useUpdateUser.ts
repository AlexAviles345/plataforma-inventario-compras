import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, type FieldPath } from 'react-hook-form';
import { toast } from 'sonner';

import { GatewayApiError } from '@shared/services/gateway-api-error';

import {
  userEditSchema,
  type UserEditFormValues,
} from '../schemas/user-form.schema';
import { updateAdminUser } from '../services/users-admin.service';
import type { AdminUser } from '../types/users-admin.types';
import { toPersonPayload } from '../utils/person-data';
import { toAssignments } from '../utils/user-assignments';
import { toEditDefaults } from '../utils/user-form-defaults';
import { userQueryKeys } from './user-query-keys';

export function useUpdateUser(
  user: AdminUser | undefined,
  onUpdated: () => void,
) {
  const queryClient = useQueryClient();
  const form = useForm<UserEditFormValues>({
    resolver: zodResolver(userEditSchema),
    defaultValues: toEditDefaults(user),
  });
  const mutation = useMutation({
    mutationFn: (values: UserEditFormValues) =>
      updateAdminUser(values.userId, {
        expectedVersion: values.expectedVersion,
        email: values.email.trim().toLowerCase(),
        ...toPersonPayload(values),
        ...(values.password.length > 0 ? { password: values.password } : {}),
        active: values.active,
        consoleAccess: values.consoleAccess,
        assignments: toAssignments(values.inventoryRole, values.purchasesRole),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: userQueryKeys.all });
      toast.success('Usuario actualizado correctamente');
      onUpdated();
    },
    onError: (error) => {
      if (!(error instanceof GatewayApiError)) return;
      if (error.code === 'VERSION_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: userQueryKeys.all });
      }
      error.details?.forEach((detail) => {
        if (detail.field) {
          form.setError(detail.field as FieldPath<UserEditFormValues>, {
            type: 'server',
            message: detail.message,
          });
        }
      });
    },
  });

  // La página valida y pide confirmación antes de llamar a save.
  return {
    form,
    mutation,
    save: (values: UserEditFormValues, options?: { onError?: () => void }) =>
      mutation.mutate(values, { onError: options?.onError }),
  };
}
