import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import '@/app/globals.css';
import { queryClient } from '@shared/config/query-client.config';
import { AppRouter } from '@/app/router/AppRouter';
import { useSessionStore } from '@shared/stores/auth-session.store';
import { resetTheme, startThemeSync } from '@shared/stores/theme.store';

const root = document.getElementById('root');
const routerBase = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

if (!root) {
  throw new Error('No se encontró el elemento raíz de la aplicación');
}

startThemeSync();

useSessionStore.subscribe((next, previous) => {
  const owner = (sessions: typeof next.sessions) =>
    Object.values(sessions)[0]?.claims.sub;
  if (owner(previous.sessions) !== owner(next.sessions)) queryClient.clear();
  // Al cerrar sesión se olvida el tema descargado de la cuenta.
  if (owner(previous.sessions) && !owner(next.sessions)) resetTheme();
});

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={routerBase}>
        <AppRouter />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
