import { act, render, screen, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useAuthSessionStore } from '@shared/stores/auth-session.store';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';
import { ProtectedRouteGuard } from './ProtectedRouteGuard';

function renderGuard() {
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route element={<ProtectedRouteGuard />}>
          <Route path="/dashboard" element={<p>Panel protegido</p>} />
        </Route>
        <Route path="/login" element={<p>Pantalla de acceso</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function renewed(token: string) {
  return HttpResponse.json({
    error: false,
    statusCode: 200,
    message: 'Sesión renovada exitosamente',
    data: { accessToken: token, tokenType: 'Bearer', expiresIn: 900 },
  });
}

/** Sesión renovable cuyo access token vence dentro del margen de renovación. */
function installExpiringRenewableSession(expiresIn = 10) {
  document.cookie = 'td_csrf_console=guard-proof; Path=/';
  useAuthSessionStore
    .getState()
    .setRenewableAccessToken(createAccessToken({ expiresIn }));
}

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

describe('ProtectedRouteGuard', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('conserva la sesión sin conexión y la renueva al reconectarse', async () => {
    installExpiringRenewableSession();
    const originalToken =
      useAuthSessionStore.getState().sessions.INVENTORY?.accessToken;
    const nextToken = createAccessToken({ expiresIn: 900 });
    let refreshes = 0;
    mockApiServer.use(
      http.post(/\/api\/auth\/refresh$/, () => {
        refreshes += 1;
        return renewed(nextToken);
      }),
    );
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    renderGuard();

    expect(await screen.findByText('Panel protegido')).toBeInTheDocument();
    // El refresh sin red falla antes de salir; la sesión local se conserva.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(refreshes).toBe(0);
    expect(useAuthSessionStore.getState().sessions.INVENTORY?.accessToken).toBe(
      originalToken,
    );

    act(() => setOnline(true));

    await waitFor(() =>
      expect(
        useAuthSessionStore.getState().sessions.INVENTORY?.accessToken,
      ).toBe(nextToken),
    );
    expect(refreshes).toBe(1);
    expect(screen.getByText('Panel protegido')).toBeInTheDocument();
  });

  it('muestra la renovación pendiente si el token ya venció sin conexión', async () => {
    installExpiringRenewableSession(1);
    // El store no admite tokens vencidos: se instala vigente y se adelanta el reloj.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 5_000);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    renderGuard();

    expect(
      await screen.findByText(/Tu sesión se renovará automáticamente/),
    ).toBeInTheDocument();
    expect(screen.queryByText('Pantalla de acceso')).not.toBeInTheDocument();
    expect(useAuthSessionStore.getState().renewableSystem).toBe('INVENTORY');
  });

  it('termina la sesión cuando Auth rechaza el refresh', async () => {
    installExpiringRenewableSession();
    mockApiServer.use(
      http.post(/\/api\/auth\/refresh$/, () =>
        HttpResponse.json(
          {
            error: true,
            statusCode: 401,
            code: 'INVALID_REFRESH_TOKEN',
            message: 'Sesión inválida',
            source: 'auth',
            timestamp: new Date().toISOString(),
          },
          { status: 401 },
        ),
      ),
    );

    renderGuard();

    expect(await screen.findByText('Pantalla de acceso')).toBeInTheDocument();
    expect(useAuthSessionStore.getState().sessions.INVENTORY).toBeUndefined();
  });
});
