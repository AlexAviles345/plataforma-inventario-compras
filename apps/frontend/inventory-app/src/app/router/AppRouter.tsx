import { Route, Routes } from 'react-router-dom';
import { PwaStatus } from '@/app/PwaStatus';
import { OperationalLayout } from '@/app/layout/OperationalLayout';
import { InventoryGuard } from '@/app/session/InventoryGuard';
import { SessionBootstrap } from '@/app/session/SessionBootstrap';
import { LoginPage } from '@/app/auth/LoginPage';
import { NoAccessPage } from '@/app/auth/NoAccessPage';

export function AppRouter() {
  return (
    <SessionBootstrap>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/sin-acceso" element={<NoAccessPage />} />
        <Route element={<InventoryGuard />}>
          <Route element={<OperationalLayout />}>
            <Route path="*" element={<h1>Inventario</h1>} />
          </Route>
        </Route>
      </Routes>
      <PwaStatus />
    </SessionBootstrap>
  );
}
