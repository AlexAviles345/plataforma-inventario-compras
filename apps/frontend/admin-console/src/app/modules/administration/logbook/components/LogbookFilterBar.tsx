import { useState, type FormEvent } from 'react';
import { RotateCcw, Search, X } from 'lucide-react';

import { Badge } from '@shared/components/ui/badge';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@shared/components/ui/select';

import {
  LOGBOOK_SOURCES,
  type LogbookSource,
  type LogbookSystem,
} from '../types/logbook.types';
import {
  PERIOD_LABELS,
  PERIODS,
  type LogbookPeriod,
} from '../utils/logbook-entries';
import {
  hasActiveFilters,
  type LogbookFilters,
} from '../utils/logbook-filters';
import {
  ACTIONS_BY_SYSTEM,
  actionLabel,
  DIRECT_ACTIONS,
  SOURCE_LABELS,
} from '../utils/logbook-labels';

const ALL = 'ALL';

interface LogbookFilterBarProps {
  system: LogbookSystem;
  filters: LogbookFilters;
  onChange: (changes: Partial<LogbookFilters>) => void;
  onReset: () => void;
}

export function LogbookFilterBar({
  system,
  filters,
  onChange,
  onReset,
}: LogbookFilterBarProps) {
  const [search, setSearch] = useState(filters.search ?? '');
  const [lastSearch, setLastSearch] = useState(filters.search);
  // Si la URL cambia la búsqueda (por ejemplo, al limpiar), el campo la sigue.
  if (lastSearch !== filters.search) {
    setLastSearch(filters.search);
    setSearch(filters.search ?? '');
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onChange({ search: search.trim() || undefined });
  };

  const chips = [
    filters.userId && {
      key: 'userId',
      label: `Usuario: ${filters.userLabel ?? filters.userId}`,
      clear: { userId: undefined, userLabel: undefined },
    },
    filters.recordId && {
      key: 'recordId',
      label: `Registro: ${filters.recordId}`,
      clear: { recordId: undefined },
    },
    filters.requestId && {
      key: 'requestId',
      label: `Petición: ${filters.requestId}`,
      clear: { requestId: undefined },
    },
  ].filter(Boolean) as {
    key: string;
    label: string;
    clear: Partial<LogbookFilters>;
  }[];

  return (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(14rem,1.4fr)_repeat(4,minmax(9rem,1fr))] xl:items-end">
        <form
          onSubmit={submit}
          className="space-y-2 md:col-span-2 xl:col-span-1"
        >
          <Label htmlFor="logbook-search">Buscar</Label>
          <div className="flex gap-2">
            <Input
              id="logbook-search"
              type="search"
              value={search}
              maxLength={200}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Descripción o correo electrónico"
            />
            <Button
              type="submit"
              variant="outline"
              size="icon"
              aria-label="Buscar"
            >
              <Search />
            </Button>
          </div>
        </form>

        <FilterSelect
          id="logbook-period"
          label="Periodo"
          value={filters.period}
          onChange={(value) => onChange({ period: value as LogbookPeriod })}
          options={PERIODS.map((period) => [period, PERIOD_LABELS[period]])}
        />

        <FilterSelect
          id="logbook-success"
          label="Resultado"
          value={
            filters.success === undefined
              ? ALL
              : filters.success
                ? 'true'
                : 'false'
          }
          onChange={(value) =>
            onChange({ success: value === ALL ? undefined : value === 'true' })
          }
          options={[
            [ALL, 'Todos'],
            ['true', 'Exitosos'],
            ['false', 'Rechazados'],
          ]}
        />

        <FilterSelect
          id="logbook-source"
          label="Origen"
          value={filters.source ?? ALL}
          onChange={(value) =>
            onChange({
              source: value === ALL ? undefined : (value as LogbookSource),
            })
          }
          options={[
            [ALL, 'Todos'],
            ...LOGBOOK_SOURCES.map(
              (source) => [source, SOURCE_LABELS[source]] as [string, string],
            ),
          ]}
        />

        <div className="space-y-2">
          <Label htmlFor="logbook-action">Acción</Label>
          <Select
            value={filters.action ?? ALL}
            onValueChange={(value) =>
              onChange({ action: value === ALL ? undefined : value })
            }
          >
            <SelectTrigger id="logbook-action" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todas</SelectItem>
              {ACTIONS_BY_SYSTEM[system].map((action) => (
                <SelectItem key={action} value={action}>
                  {actionLabel(action)}
                </SelectItem>
              ))}
              <SelectSeparator />
              {DIRECT_ACTIONS.map((action) => (
                <SelectItem key={action} value={action}>
                  {actionLabel(action)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {filters.period === 'custom' && (
        <div className="grid gap-3 sm:grid-cols-2 md:max-w-md">
          <div className="space-y-2">
            <Label htmlFor="logbook-from">Desde</Label>
            <Input
              id="logbook-from"
              type="date"
              value={filters.from ?? ''}
              max={filters.to}
              onChange={(event) =>
                onChange({ from: event.target.value || undefined })
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="logbook-to">Hasta</Label>
            <Input
              id="logbook-to"
              type="date"
              value={filters.to ?? ''}
              min={filters.from}
              onChange={(event) =>
                onChange({ to: event.target.value || undefined })
              }
            />
          </div>
        </div>
      )}

      {(chips.length > 0 || hasActiveFilters(filters)) && (
        <div className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <Badge
              key={chip.key}
              variant="secondary"
              className="max-w-full gap-1 py-1 pr-1 font-normal"
            >
              <span className="truncate">{chip.label}</span>
              <button
                type="button"
                className="rounded-full p-0.5 hover:bg-foreground/10"
                aria-label={`Quitar filtro ${chip.label}`}
                onClick={() => onChange(chip.clear)}
              >
                <X className="size-3" />
              </button>
            </Badge>
          ))}
          {hasActiveFilters(filters) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-auto"
              onClick={onReset}
            >
              <RotateCcw /> Restablecer filtros
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([optionValue, optionLabel]) => (
            <SelectItem key={optionValue} value={optionValue}>
              {optionLabel}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
