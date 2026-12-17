import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { PwaStatus } from '@/app/PwaStatus';
import { OperationalLayout } from '@/app/layout/OperationalLayout';
import { InventoryGuard } from '@/app/session/InventoryGuard';
import { SessionBootstrap } from '@/app/session/SessionBootstrap';
import { LoginPage } from '@/app/auth/LoginPage';
import { NoAccessPage } from '@/app/auth/NoAccessPage';
const DashboardPage = lazy(() =>
  import('@/app/products/DashboardPage').then((module) => ({
    default: module.DashboardPage,
  })),
);
const ProductsPage = lazy(() =>
  import('@/app/products/ProductsPage').then((module) => ({
    default: module.ProductsPage,
  })),
);
const ProductFormPage = lazy(() =>
  import('@/app/products/ProductFormPage').then((module) => ({
    default: module.ProductFormPage,
  })),
);
const ProductDetailPage = lazy(() =>
  import('@/app/products/ProductDetailPage').then((module) => ({
    default: module.ProductDetailPage,
  })),
);
const AdjustmentPage = lazy(() =>
  import('@/app/products/AdjustmentPage').then((module) => ({
    default: module.AdjustmentPage,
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
const HistoryPage = lazy(() =>
  import('@/app/products/HistoryPage').then((module) => ({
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
