import { ArrowRight, LoaderCircle, Save } from 'lucide-react';

import { Button } from '@shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';

import type { UserChange } from '../utils/user-changes';

interface UserEditConfirmDialogProps {
  open: boolean;
  userName: string;
  changes: UserChange[];
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function UserEditConfirmDialog({
  open,
  userName,
  changes,
  pending,
  onCancel,
  onConfirm,
}: UserEditConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onCancel();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>¿Guardar los cambios?</DialogTitle>
          <DialogDescription>
            Se actualizará la cuenta de {userName}. Revisa los cambios antes de
            aplicarlos.
          </DialogDescription>
        </DialogHeader>

        {changes.length > 0 ? (
          <dl className="divide-y rounded-lg border text-sm">
            {changes.map((change) => (
              <div
                key={change.label}
                className="grid gap-1 px-3 py-2.5 sm:grid-cols-[9rem_1fr] sm:gap-3"
              >
                <dt className="font-medium">{change.label}</dt>
                <dd className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  {change.from && (
                    <>
                      <span className="break-all text-muted-foreground line-through">
                        {change.from}
                      </span>
                      <ArrowRight
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-label="cambia a"
                      />
                    </>
                  )}
                  <span className="break-all">{change.to}</span>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
            No hay cambios para guardar.
          </p>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={pending}
          >
            Volver a editar
          </Button>
          <Button
            type="button"
            onClick={onConfirm}
            disabled={pending || changes.length === 0}
          >
            {pending ? <LoaderCircle className="animate-spin" /> : <Save />}
            {pending ? 'Guardando…' : 'Confirmar y guardar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
