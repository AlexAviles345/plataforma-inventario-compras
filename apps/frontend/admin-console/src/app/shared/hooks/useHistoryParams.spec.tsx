import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  Link,
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  type Location,
} from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import {
  filtersState,
  loginState,
  returnState,
  useHistoryParams,
} from './useHistoryParams';

function Filtered() {
  const [params, setParams] = useHistoryParams();
  const location = useLocation();
  return (
    <>
      <p data-testid="params">{params.toString()}</p>
      <p data-testid="search">{location.search}</p>
      <p data-testid="notice">
        {String((location.state as { notice?: string } | null)?.notice ?? '')}
      </p>
      <button
        type="button"
        onClick={() => setParams({ search: 'ana@td.test', page: '2' })}
      >
        Filtrar
      </button>
      <button
        type="button"
        onClick={() =>
          setParams((previous) => {
            previous.set('page', '3');
            return previous;
          })
        }
      >
        Página 3
      </button>
    </>
  );
}

function Login() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() =>
        void navigate('/lista', {
          replace: true,
          state: returnState(location.state),
        })
      }
    >
      Entrar
    </button>
  );
}

function renderAt(entry: string | { pathname: string; state: unknown }) {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/lista" element={<Filtered />} />
        <Route path="/login" element={<Login />} />
        <Route
          path="/inicio"
          element={
            <Link to="/lista" state={filtersState({ search: 'ana@td.test' })}>
              Abrir filtrada
            </Link>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

describe('useHistoryParams', () => {
  it('keeps the filters out of the URL', async () => {
    const user = renderAt('/lista');

    await user.click(screen.getByRole('button', { name: 'Filtrar' }));
    expect(screen.getByTestId('params')).toHaveTextContent(
      'search=ana%40td.test&page=2',
    );
    expect(screen.getByTestId('search')).toBeEmptyDOMElement();

    await user.click(screen.getByRole('button', { name: 'Página 3' }));
    expect(screen.getByTestId('params')).toHaveTextContent(
      'search=ana%40td.test&page=3',
    );
  });

  it('drops the state of the previous navigation, like useSearchParams', async () => {
    const user = renderAt({
      pathname: '/lista',
      state: { notice: 'Orden creada' },
    });
    expect(screen.getByTestId('notice')).toHaveTextContent('Orden creada');

    await user.click(screen.getByRole('button', { name: 'Filtrar' }));
    expect(screen.getByTestId('notice')).toBeEmptyDOMElement();
  });

  it('adopts the filters of an old link and removes them from the address', () => {
    renderAt('/lista?status=DRAFT&page=2');

    expect(screen.getByTestId('params')).toHaveTextContent(
      'status=DRAFT&page=2',
    );
    expect(screen.getByTestId('search')).toBeEmptyDOMElement();
  });

  it('keeps the filters after signing in again', async () => {
    const expired = { state: filtersState({ status: 'DRAFT' }) } as Location;
    const user = renderAt({ pathname: '/login', state: loginState(expired) });

    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(screen.getByTestId('params')).toHaveTextContent('status=DRAFT');
  });

  it('opens a screen already filtered through the navigation state', async () => {
    const user = renderAt('/inicio');

    await user.click(screen.getByRole('link', { name: 'Abrir filtrada' }));

    expect(screen.getByTestId('params')).toHaveTextContent(
      'search=ana%40td.test',
    );
    expect(screen.getByTestId('search')).toBeEmptyDOMElement();
  });
});
