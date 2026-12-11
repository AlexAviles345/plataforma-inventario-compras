import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';

function localDay(value: string | null, exclusiveEnd = false) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  if (exclusiveEnd) date.setDate(date.getDate() - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function OrderSearchFilters() {
  const [params, setParams] = useSearchParams();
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
      className="grid gap-4 rounded-xl border border-line bg-surface p-5 sm:grid-cols-2 lg:grid-cols-4"
    >
      <label className="grid gap-2 text-sm">
        Buscar proveedor
        <input
          type="search"
          name="search"
          maxLength={200}
          defaultValue={params.get('search') ?? ''}
          className="rounded-lg border border-line bg-canvas p-2"
        />
      </label>
      <label className="grid gap-2 text-sm">
        Desde
        <input
          type="date"
          name="from"
          defaultValue={localDay(params.get('createdFrom'))}
          className="rounded-lg border border-line bg-canvas p-2"
        />
      </label>
      <label className="grid gap-2 text-sm">
        Hasta (incluido)
        <input
          type="date"
          name="to"
          defaultValue={localDay(params.get('createdTo'), true)}
          className="rounded-lg border border-line bg-canvas p-2"
        />
      </label>
      <button
        type="submit"
        className="self-end rounded-lg bg-brand px-4 py-2 text-on-brand"
      >
        Buscar órdenes
      </button>
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
    </form>
  );
}
