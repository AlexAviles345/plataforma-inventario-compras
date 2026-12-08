import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import '@/app/globals.css';
import { AppRouter } from '@/app/router/AppRouter';
import { PwaControls } from '@/app/PwaControls';
import { useAuthSessionStore } from '@shared/stores/auth-session.store';
import { Toaster } from '@shared/components/ui/sonner';
import { TooltipProvider } from '@shared/components/ui/tooltip';
import { queryClient } from '@shared/config/query-client.config';
import { ThemeProvider } from '@shared/contexts/ThemeProvider';

const root = document.getElementById('root');
const routerBase = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

if (!root) {
  throw new Error('No se encontró el elemento raíz de la aplicación');
}

useAuthSessionStore.subscribe((next, previous) => {
  const owner = (state: typeof next) =>
    Object.values(state.sessions)[0]?.claims.sub;
  if (owner(previous) && owner(next) !== owner(previous)) queryClient.clear();
});

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <BrowserRouter basename={routerBase}>
          <TooltipProvider>
            <AppRouter />
            <PwaControls />
            <Toaster richColors closeButton />
          </TooltipProvider>
        </BrowserRouter>
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
);
