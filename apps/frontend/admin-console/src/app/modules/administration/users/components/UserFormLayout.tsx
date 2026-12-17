import type { ReactNode } from 'react';
import { ArrowLeft, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '@shared/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@shared/components/ui/card';

import { USERS_LIST_PATH } from '../users-routes';

export function UserFormHeader({
  icon: Icon,
  title,
  description,
  aside,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  aside?: ReactNode;
}) {
  return (
    <header className="space-y-3">
      <Button asChild variant="ghost" size="sm" className="-ml-3">
        <Link to={USERS_LIST_PATH}>
          <ArrowLeft /> Usuarios
        </Link>
      </Button>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex items-start gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
            <p className="mt-1.5 text-muted-foreground">{description}</p>
          </div>
        </div>
        {aside}
      </div>
    </header>
  );
}

export function UserFormSection({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card className="gap-5">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

/** Barra fija al pie del formulario para que Guardar siempre esté visible. */
export function UserFormActions({
  hint,
  children,
}: {
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="sticky bottom-4 z-10 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border bg-card/95 p-3 shadow-lg backdrop-blur sm:flex-nowrap">
      {hint && (
        <p className="basis-full text-sm text-muted-foreground sm:basis-auto">
          {hint}
        </p>
      )}
      <div className="flex flex-1 justify-end gap-2 *:flex-1 sm:*:flex-none">
        {children}
      </div>
    </div>
  );
}
