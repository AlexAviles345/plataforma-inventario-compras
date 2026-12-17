import { LoaderCircle, PackageSearch, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { usePresence } from '@shared/hooks/usePresence';

import { useProducts } from '../hooks/useProducts';
import type { ProductCatalogItem } from '../types/orders.types';

export type SelectedProduct = Pick<
  ProductCatalogItem,
  'productId' | 'sku' | 'name' | 'unit' | 'stockOnHand' | 'active'
>;

export function ProductSearchSelect({
  value,
  initialProduct,
  disabled,
  invalid,
  describedBy,
  lineNumber,
  onChange,
  onSelected,
}: {
  value: string;
  initialProduct?: SelectedProduct;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  lineNumber: number;
  onChange: (productId: string) => void;
  onSelected?: () => void;
}) {
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<SelectedProduct | undefined>(
    initialProduct,
  );
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [open, setOpen] = useState(false);
  const list = usePresence(open);
  const productsQuery = useProducts(debouncedSearch, open && !disabled);

  // Un clic o toque fuera del buscador cierra la lista de resultados.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  useEffect(() => {
    const timeout = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      250,
    );
    return () => window.clearTimeout(timeout);
  }, [search]);

  const displayedProduct =
    selected?.productId === value
      ? selected
      : initialProduct?.productId === value
        ? initialProduct
        : undefined;

  if (value && displayedProduct) {
    return (
      <div
        role="group"
        aria-label={`Producto seleccionado de la línea ${lineNumber}`}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className={`flex min-h-10 items-center rounded-lg border bg-canvas px-3 py-1.5 ${invalid ? 'border-danger-line' : 'border-line'}`}
      >
        <div className="flex w-full items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">
              {displayedProduct.name}
            </p>
            <p className="truncate text-xs text-muted">
              {displayedProduct.sku} · {displayedProduct.unit} · Existencia
              reportada: {displayedProduct.stockOnHand}
            </p>
          </div>
          <button
            type="button"
            disabled={disabled}
            aria-label={`Cambiar producto de la línea ${lineNumber}`}
            onClick={() => {
              setSelected(undefined);
              onChange('');
              setSearch('');
              setOpen(true);
            }}
            className="grid size-8 shrink-0 place-items-center rounded-md border border-line text-muted hover:bg-surface-muted hover:text-ink disabled:opacity-50"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative"
      onBlur={(event) => {
        // Salir con Tab a otro control también la cierra. Sin relatedTarget
        // (clic en una zona sin foco) decide el listener de pointerdown.
        const next = event.relatedTarget;
        if (next && !event.currentTarget.contains(next)) setOpen(false);
      }}
    >
      <div className="relative">
        <PackageSearch className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <input
          ref={inputRef}
          type="search"
          value={search}
          disabled={disabled}
          aria-label={`Buscar producto de la línea ${lineNumber}`}
          aria-controls={open ? listboxId : undefined}
          aria-expanded={open}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          aria-haspopup="listbox"
          role="combobox"
          autoComplete="off"
          placeholder="Buscar por SKU o nombre"
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setSearch(event.target.value);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setOpen(false);
            } else if (event.key === 'ArrowDown') {
              const firstOption = document
                .getElementById(listboxId)
                ?.querySelector<HTMLElement>('[data-product-option]');
              if (firstOption) {
                event.preventDefault();
                firstOption.focus();
              }
            }
          }}
          className="purchase-field pr-9 pl-9"
        />
        {productsQuery.isFetching && (
          <LoaderCircle className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted" />
        )}
      </div>

      {list.present && (
        <div
          id={listboxId}
          role="listbox"
          data-state={list.state}
          data-motion="popover"
          onAnimationEnd={list.onAnimationEnd}
          inert={!open}
          aria-hidden={open ? undefined : true}
          className="motion-pop absolute z-20 mt-2 origin-top max-h-72 w-full overflow-y-auto rounded-lg border border-line bg-canvas p-1 shadow-2xl"
        >
          {productsQuery.error && (
            <p role="alert" className="p-3 text-sm text-danger">
              No fue posible consultar el catálogo.
            </p>
          )}
          {productsQuery.data?.products.map((product) => (
            <button
              key={product.productId}
              type="button"
              role="option"
              data-product-option
              aria-selected={product.productId === value}
              onClick={() => {
                setSelected(product);
                onChange(product.productId);
                setOpen(false);
                onSelected?.();
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  setOpen(false);
                  inputRef.current?.focus();
                  return;
                }
                if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
                event.preventDefault();
                const options = Array.from(
                  document
                    .getElementById(listboxId)
                    ?.querySelectorAll<HTMLElement>('[data-product-option]') ??
                    [],
                );
                const current = options.indexOf(event.currentTarget);
                const delta = event.key === 'ArrowDown' ? 1 : -1;
                options[
                  (current + delta + options.length) % options.length
                ]?.focus();
              }}
              className="block w-full rounded-lg px-3 py-2 text-left hover:bg-surface-muted focus:bg-surface-muted"
            >
              <span className="block truncate text-sm font-medium">
                {product.name}
              </span>
              <span className="mt-1 block text-xs text-muted">
                {product.sku} · {product.unit} · Existencia reportada:{' '}
                {product.stockOnHand}
              </span>
            </button>
          ))}
          {productsQuery.data?.products.length === 0 && (
            <p className="p-3 text-sm text-muted">
              No se encontraron productos activos.
            </p>
          )}
          {!productsQuery.data && productsQuery.isLoading && (
            <p className="p-3 text-sm text-muted">Buscando productos…</p>
          )}
        </div>
      )}
    </div>
  );
}
