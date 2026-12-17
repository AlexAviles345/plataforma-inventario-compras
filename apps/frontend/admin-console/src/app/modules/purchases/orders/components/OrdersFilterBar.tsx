import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, RotateCcw, Search } from 'lucide-react';

import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/components/ui/select';
import { cn } from '@shared/utils/cn';

import { orderQueryKeys } from '../hooks/order-query-keys';
import { useRequesterSuggestions } from '../hooks/useRequesterSuggestions';
import { listRequesters } from '../services/purchase-orders.service';
import type {
  PurchaseOrderStatus,
  RequesterSuggestion,
} from '../types/purchase-orders.types';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LISTBOX_ID = 'requester-suggestions';

interface OrdersFilterBarProps {
  status?: PurchaseOrderStatus;
  requesterId?: string;
  showRequester: boolean;
  onChange: (filters: {
    status?: PurchaseOrderStatus;
    requesterId?: string;
  }) => void;
}

export function OrdersFilterBar({
  status,
  requesterId,
  showRequester,
  onChange,
}: OrdersFilterBarProps) {
  const queryClient = useQueryClient();
  // null mientras no se edita: el campo muestra el solicitante ya aplicado.
  const [text, setText] = useState<string | null>(null);
  const [selected, setSelected] = useState<RequesterSuggestion>();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [notice, setNotice] = useState<string>();
  const [resolving, setResolving] = useState(false);

  const search = text ?? requesterId ?? '';
  const suggestions = useRequesterSuggestions(
    search,
    showRequester && (open || (text === null && Boolean(requesterId))),
  );
  const items = suggestions.data ?? [];
  const appliedRequester =
    text === null
      ? items.find((item) => item.userId === requesterId)
      : undefined;
  const value = text ?? appliedRequester?.fullName ?? requesterId ?? '';
  const listVisible = open && text !== null && !suggestions.isLoading;

  /** Pasa del solicitante aplicado a un texto editable que lo conserva. */
  const startEditing = () => {
    if (text !== null) return;
    setText(value);
    setSelected(appliedRequester);
  };

  const choose = (item: RequesterSuggestion) => {
    setText(item.fullName);
    setSelected(item);
    setOpen(false);
    setActive(-1);
    setNotice(undefined);
  };

  /** Identificador a filtrar, o null si el texto no basta para elegir uno. */
  const resolveRequester = async (): Promise<string | undefined | null> => {
    if (text === null) return requesterId;
    const term = text.trim();
    if (!term) return undefined;
    if (selected) return selected.userId;
    if (UUID_PATTERN.test(term)) return term.toLowerCase();
    const matches = await queryClient.fetchQuery({
      queryKey: orderQueryKeys.requesters(term),
      queryFn: () => listRequesters(term),
      staleTime: 30_000,
    });
    if (matches.length === 1) return matches[0].userId;
    setNotice(
      matches.length === 0
        ? 'No se encontró un solicitante con órdenes que coincida con la búsqueda.'
        : 'Varios solicitantes coinciden con la búsqueda. Seleccione uno de la lista.',
    );
    setOpen(matches.length > 0);
    return null;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setNotice(undefined);
    setResolving(true);
    try {
      const resolved = await resolveRequester();
      if (resolved !== null) {
        setOpen(false);
        onChange({ status, requesterId: resolved });
      }
    } catch {
      setNotice('No fue posible consultar los solicitantes. Intente de nuevo.');
    } finally {
      setResolving(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      startEditing();
      setOpen(true);
      if (items.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current) => (current + step + items.length) % items.length);
    } else if (event.key === 'Enter' && listVisible && items[active]) {
      event.preventDefault();
      choose(items[active]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="grid gap-4 rounded-xl border bg-card p-4 md:grid-cols-[minmax(12rem,0.6fr)_1fr_auto] md:items-end"
    >
      {/* gap y no space-y: dentro de un form, Select agrega un <select> oculto
          al final y space-y dejaría margen bajo el selector visible. */}
      <div className="grid gap-2">
        <Label>Estado</Label>
        <Select
          value={status ?? 'ALL'}
          onValueChange={(next) =>
            onChange({
              status:
                next === 'ALL' ? undefined : (next as PurchaseOrderStatus),
              requesterId,
            })
          }
        >
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">Todos los estados</SelectItem>
            <SelectItem value="DRAFT">Borrador</SelectItem>
            <SelectItem value="SUBMITTED">Enviada</SelectItem>
            <SelectItem value="CANCELLED">Cancelada</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {showRequester ? (
        <div className="relative grid gap-2">
          <Label htmlFor="requesterId">Solicitante</Label>
          <Input
            id="requesterId"
            role="combobox"
            autoComplete="off"
            aria-autocomplete="list"
            aria-expanded={listVisible}
            aria-controls={LISTBOX_ID}
            aria-activedescendant={
              listVisible && items[active]
                ? `${LISTBOX_ID}-${items[active].userId}`
                : undefined
            }
            aria-describedby={notice ? 'requester-notice' : undefined}
            value={value}
            onChange={(event) => {
              setText(event.target.value);
              setSelected(undefined);
              setOpen(true);
              setActive(-1);
              setNotice(undefined);
            }}
            onFocus={() => {
              if (text !== null) setOpen(true);
            }}
            onClick={() => {
              startEditing();
              setOpen(true);
            }}
            onBlur={() => setOpen(false)}
            onKeyDown={onKeyDown}
            placeholder="Nombre, correo o identificador"
          />
          {listVisible && (
            <ul
              id={LISTBOX_ID}
              role="listbox"
              aria-label="Solicitantes"
              className="absolute top-full right-0 left-0 z-50 mt-1 max-h-72 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
            >
              {items.length === 0 ? (
                <li className="px-2 py-3 text-center text-sm text-muted-foreground">
                  Ningún solicitante con órdenes coincide con la búsqueda.
                </li>
              ) : (
                items.map((item, index) => (
                  <li
                    key={item.userId}
                    id={`${LISTBOX_ID}-${item.userId}`}
                    role="option"
                    aria-selected={index === active}
                    // mousedown y no click: así el campo no pierde el foco antes.
                    onMouseDown={(event) => {
                      event.preventDefault();
                      choose(item);
                    }}
                    onMouseEnter={() => setActive(index)}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-sm px-2 py-1.5 text-sm',
                      index === active && 'bg-accent text-accent-foreground',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {item.fullName}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {item.email}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {item.orderCount === 1
                        ? '1 orden'
                        : `${item.orderCount} órdenes`}
                    </span>
                  </li>
                ))
              )}
            </ul>
          )}
          {notice && (
            <p
              id="requester-notice"
              role="alert"
              className="text-xs text-destructive"
            >
              {notice}
            </p>
          )}
        </div>
      ) : (
        <div className="text-sm text-muted-foreground">
          Se muestran únicamente tus órdenes.
        </div>
      )}
      <div className="flex gap-2">
        {showRequester && (
          <Button type="submit" variant="outline" disabled={resolving}>
            {resolving ? <LoaderCircle className="animate-spin" /> : <Search />}{' '}
            Buscar
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Limpiar filtros"
          onClick={() => {
            setText('');
            setSelected(undefined);
            setNotice(undefined);
            onChange({});
          }}
        >
          <RotateCcw />
        </Button>
      </div>
    </form>
  );
}
