import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { PwaStatus } from '@/app/PwaStatus';
import { OperationalLayout } from '@modules/layout';
import { PurchasesGuard } from './PurchasesGuard';
import { SessionBootstrap } from './SessionBootstrap';

const DashboardPage = lazy(() =>
  import('@modules/dashboard/page').then((module) => ({
    default: module.DashboardPage,
  })),
);
const OrdersPage = lazy(() =>
  import('@modules/orders/page').then((module) => ({
    default: module.OrdersPage,
  })),
);
const OrderFormPage = lazy(() =>
  import('@modules/orders/form/page').then((module) => ({
    default: module.OrderFormPage,
  })),
);
const OrderDetailPage = lazy(() =>
  import('@modules/orders/detail/page').then((module) => ({
    default: module.OrderDetailPage,
  })),
);
const UsersPage = lazy(() =>
  import('@modules/administration/users/page').then((module) => ({
    default: module.UsersPage,
  })),
);
const LogbookPage = lazy(() =>
  import('@modules/administration/logbook/page').then((module) => ({
    default: module.LogbookPage,
  })),
);
const LogbookOperationPage = lazy(() =>
  import('@modules/administration/logbook/operation/page').then((module) => ({
    default: module.LogbookOperationPage,
  })),
);
const ProfilePage = lazy(() =>
  import('@modules/profile/page').then((module) => ({
    default: module.ProfilePage,
  })),
);
const LoginPage = lazy(() =>
  import('@auth/login/page').then((module) => ({
    default: module.LoginPage,
  })),
);
const NoAccessPage = lazy(() =>
  import('@shared/components/layout/NoAccessPage').then((module) => ({
    default: module.NoAccessPage,
  })),
);

export function AppRouter() {
  return (
    <SessionBootstrap>
      <>
        <Suspense
          fallback={
            <main className="grid min-h-screen place-items-center bg-canvas text-ink">
              <p role="status" className="text-sm text-muted">
                Cargando…
              </p>
            </main>
          }
        >
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/sin-acceso" element={<NoAccessPage />} />
            <Route element={<PurchasesGuard />}>
              <Route element={<OperationalLayout />}>
                <Route index element={<DashboardPage />} />
                <Route path="/ordenes" element={<OrdersPage />} />
                <Route path="/ordenes/nueva" element={<OrderFormPage />} />
                <Route path="/ordenes/:orderId" element={<OrderDetailPage />} />
                <Route path="/usuarios" element={<UsersPage />} />
                <Route path="/bitacora" element={<LogbookPage />} />
                <Route
                  path="/bitacora/:entryId"
                  element={<LogbookOperationPage />}
                />
                <Route path="/perfil" element={<ProfilePage />} />
                <Route
                  path="/ordenes/:orderId/editar"
                  element={<OrderFormPage />}
                />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <PwaStatus />
      </>
    </SessionBootstrap>
  );
}
