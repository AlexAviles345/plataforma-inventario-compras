import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';

import { ApiErrorAlert } from '@shared/components/data-display/ApiErrorAlert';
import { Button } from '@shared/components/ui/button';
import { Skeleton } from '@shared/components/ui/skeleton';

import { UserEditForm } from '../components/UserEditForm';
import { useAdminUser } from '../hooks/useAdminUser';
import { USERS_LIST_PATH } from '../users-routes';

export function UserEditPage() {
  const { userId } = useParams<{ userId: string }>();
  const userQuery = useAdminUser(userId);

  if (userQuery.isLoading) {
    return (
      <div className="space-y-6" aria-label="Cargando usuario">
        <Skeleton className="h-20 w-full max-w-md" />
        <Skeleton className="h-56" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (userQuery.error || !userQuery.data) {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm" className="-ml-3">
          <Link to={USERS_LIST_PATH}>
            <ArrowLeft /> Usuarios
          </Link>
        </Button>
        <ApiErrorAlert
          error={userQuery.error ?? new Error('No se encontró el usuario')}
        />
      </div>
    );
  }

  return <UserEditForm key={userQuery.data.id} user={userQuery.data} />;
}
