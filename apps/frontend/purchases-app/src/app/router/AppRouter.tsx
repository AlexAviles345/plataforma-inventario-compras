import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { PwaStatus } from '@/app/PwaStatus';
import { OperationalLayout } from '@/app/layout/OperationalLayout';
import { PurchasesGuard } from '@/app/session/PurchasesGuard';
import { SessionBootstrap } from '@/app/session/SessionBootstrap';

const DashboardPage = lazy(() =>
  import('@/app/dashboard/DashboardPage').then((module) => ({
    default: module.DashboardPage,
  })),
);
const OrdersPage = lazy(() =>
  import('@/app/orders/OrdersPage').then((module) => ({
    default: module.OrdersPage,
  })),
);
const OrderFormPage = lazy(() =>
  import('@/app/orders/OrderFormPage').then((module) => ({
    default: module.OrderFormPage,
  })),
);
const OrderDetailPage = lazy(() =>
  import('@/app/orders/OrderDetailPage').then((module) => ({
    default: module.OrderDetailPage,
  })),
);
const UsersPage = lazy(() =>
  import('@/app/users/UsersPage').then((module) => ({
    default: module.UsersPage,
  })),
);
const LogbookPage = lazy(() =>
  import('@/app/logbook/LogbookPage').then((module) => ({
    default: module.LogbookPage,
  })),
);
const LogbookOperationPage = lazy(() =>
  import('@/app/logbook/LogbookOperationPage').then((module) => ({
    default: module.LogbookOperationPage,
  })),
);
const ProfilePage = lazy(() =>
  import('@/app/profile/ProfilePage').then((module) => ({
    default: module.ProfilePage,
  })),
);
const LoginPage = lazy(() =>
  import('@/app/auth/LoginPage').then((module) => ({
    default: module.LoginPage,
  })),
);
const NoAccessPage = lazy(() =>
  import('@/app/auth/NoAccessPage').then((module) => ({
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
