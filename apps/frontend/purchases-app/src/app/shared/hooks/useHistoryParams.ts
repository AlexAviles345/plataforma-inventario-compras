import { useCallback, useEffect, useMemo } from 'react';
import { useLocation, useNavigate, type Location } from 'react-router-dom';

/*
 * Filtros de una pantalla guardados en el estado del historial y no en la URL.
 * Así no aparecen en la barra de direcciones ni en el historial del navegador,
 * ni viajan al servidor; aun así se conservan al recargar y con atrás/adelante
 * en la misma pestaña. Misma forma de uso que useSearchParams.
 */

const FILTERS_KEY = 'filters';

type ParamsInit = URLSearchParams | Record<string, string> | string;

export type SetHistoryParams = (
  next: ParamsInit | ((previous: URLSearchParams) => ParamsInit),
  options?: { replace?: boolean },
) => void;

function asRecord(state: unknown): Record<string, unknown> {
  return typeof state === 'object' && state !== null
    ? (state as Record<string, unknown>)
    : {};
}

function readFilters(location: Location): string {
  const stored = asRecord(location.state)[FILTERS_KEY];
  if (typeof stored === 'string') return stored;
  // Enlaces o marcadores anteriores que todavía traen los filtros en la URL.
  return location.search.replace(/^\?/, '');
}

/**
 * Estado para ir al inicio de sesión sin perder los filtros de la pantalla a
 * la que se regresará (ya no viajan en returnTo).
 */
export function loginState(location: Location): { returnState: unknown } {
  return { returnState: location.state ?? null };
}

/** Estado con el que se regresa a returnTo después de iniciar sesión. */
export function returnState(loginLocationState: unknown): unknown {
  return asRecord(loginLocationState).returnState ?? undefined;
}

/** Estado de navegación para abrir una pantalla ya filtrada. */
export function filtersState(filters: ParamsInit): Record<string, string> {
  return { [FILTERS_KEY]: new URLSearchParams(filters).toString() };
}

export function useHistoryParams(): [URLSearchParams, SetHistoryParams] {
  const location = useLocation();
  const navigate = useNavigate();
  const raw = readFilters(location);
  const params = useMemo(() => new URLSearchParams(raw), [raw]);

  // Si los filtros llegaron en la URL, pasan al estado y la barra queda limpia.
  useEffect(() => {
    if (!location.search) return;
    void navigate(
      { pathname: location.pathname, hash: location.hash },
      {
        replace: true,
        state: { ...asRecord(location.state), ...filtersState(raw) },
      },
    );
  }, [location, navigate, raw]);

  const setParams = useCallback<SetHistoryParams>(
    (next, options) => {
      const resolved =
        typeof next === 'function' ? next(new URLSearchParams(raw)) : next;
      // Como useSearchParams: una navegación nueva no arrastra otro estado
      // (por ejemplo, un aviso de "orden creada").
      void navigate(
        { pathname: location.pathname, hash: location.hash },
        { replace: options?.replace, state: filtersState(resolved) },
      );
    },
    [location.hash, location.pathname, navigate, raw],
  );

  return [params, setParams];
}
