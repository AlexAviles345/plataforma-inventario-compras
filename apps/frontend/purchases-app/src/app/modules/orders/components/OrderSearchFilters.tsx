import { useState, type FormEvent } from 'react';
import { CalendarRange, Search } from 'lucide-react';
import { useHistoryParams } from '@shared/hooks/useHistoryParams';

function localDay(value: string | null, exclusiveEnd = false) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  if (exclusiveEnd) date.setDate(date.getDate() - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function OrderSearchFilters() {
  const [params, setParams] = useHistoryParams();
  const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const from = String(fields.get('from') ?? '');
    const to = String(fields.get('to') ?? '');
    if (from && to && from > to) {
      setError('La fecha final debe ser igual o posterior a la inicial.');
      return;
    }
    setError('');
    const next = new URLSearchParams(params);
    for (const key of ['search', 'createdFrom', 'createdTo', 'page'])
      next.delete(key);
    const search = String(fields.get('search') ?? '').trim();
    if (search) next.set('search', search);
    if (from)
      next.set('createdFrom', new Date(`${from}T00:00:00`).toISOString());
    if (to) {
      const end = new Date(`${to}T00:00:00`);
      end.setDate(end.getDate() + 1);
      next.set('createdTo', end.toISOString());
    }
    setParams(next);
  }
  return (
    <form
      key={params.toString()}
      onSubmit={submit}
      className="purchase-filter-panel grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_auto] lg:items-end"
    >
      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-4">
        <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">
          <CalendarRange aria-hidden="true" className="size-5" />
        </span>
        <div>
          <h2 className="text-base font-semibold">Buscar órdenes</h2>
          <p className="text-xs text-muted">
            Filtra por proveedor y periodo de captura.
          </p>
        </div>
      </div>
      <label className="grid gap-2 text-sm font-medium">
        Buscar proveedor
        <input
          type="search"
          name="search"
          maxLength={200}
          defaultValue={params.get('search') ?? ''}
          className="purchase-field"
        />
      </label>
      <label className="grid gap-2 text-sm font-medium">
        Desde
        <input
          type="date"
          name="from"
          defaultValue={localDay(params.get('createdFrom'))}
          className="purchase-field"
        />
      </label>
      <label className="grid gap-2 text-sm font-medium">
        Hasta (incluido)
        <input
          type="date"
          name="to"
          defaultValue={localDay(params.get('createdTo'), true)}
          className="purchase-field"
        />
      </label>
      <button type="submit" className="purchase-primary self-end">
        <Search aria-hidden="true" className="size-4" />
        Buscar órdenes
      </button>
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-danger-soft p-3 text-sm text-danger sm:col-span-2 lg:col-span-4"
        >
          {error}
        </p>
      )}
    </form>
  );
}
