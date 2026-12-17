import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { PwaStatus } from '@/app/PwaStatus';
import { OperationalLayout } from '@modules/layout';
import { InventoryGuard } from './InventoryGuard';
import { SessionBootstrap } from './SessionBootstrap';
import { LoginPage } from '@auth/login/page';
import { NoAccessPage } from '@shared/components/layout/NoAccessPage';
const DashboardPage = lazy(() =>
  import('@modules/dashboard/page').then((module) => ({
    default: module.DashboardPage,
  })),
);
const ProductsPage = lazy(() =>
  import('@modules/products/page').then((module) => ({
    default: module.ProductsPage,
  })),
);
const ProductFormPage = lazy(() =>
  import('@modules/products/form/page').then((module) => ({
    default: module.ProductFormPage,
  })),
);
const ProductDetailPage = lazy(() =>
  import('@modules/products/detail/page').then((module) => ({
    default: module.ProductDetailPage,
  })),
);
const AdjustmentPage = lazy(() =>
  import('@modules/products/adjustment/page').then((module) => ({
    default: module.AdjustmentPage,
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
const HistoryPage = lazy(() =>
  import('@modules/products/history/page').then((module) => ({
    default: module.HistoryPage,
  })),
);

export function AppRouter() {
  return (
    <SessionBootstrap>
      <Suspense
        fallback={
          <p role="status" className="p-8 text-muted">
            Cargando Inventario…
          </p>
        }
      >
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/sin-acceso" element={<NoAccessPage />} />
          <Route element={<InventoryGuard />}>
            <Route element={<OperationalLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="/productos" element={<ProductsPage />} />
              <Route path="/productos/nuevo" element={<ProductFormPage />} />
              <Route
                path="/productos/:productId"
                element={<ProductDetailPage />}
              />
              <Route
                path="/productos/:productId/editar"
                element={<ProductFormPage />}
              />
              <Route
                path="/productos/:productId/ajuste"
                element={<AdjustmentPage />}
              />
              <Route
                path="/productos/:productId/historial"
                element={<HistoryPage />}
              />
              <Route
                path="/reabastecer"
                element={<ProductsPage replenishment />}
              />
              <Route path="/usuarios" element={<UsersPage />} />
              <Route path="/bitacora" element={<LogbookPage />} />
              <Route
                path="/bitacora/:entryId"
                element={<LogbookOperationPage />}
              />
              <Route
                path="*"
                element={
                  <div>
                    <h1>Página no encontrada</h1>
                    <a href={import.meta.env.BASE_URL}>Ir al resumen</a>
                  </div>
                }
              />
            </Route>
          </Route>
        </Routes>
      </Suspense>
      <PwaStatus />
    </SessionBootstrap>
  );
}
