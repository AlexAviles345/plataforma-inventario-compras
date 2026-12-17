import '@testing-library/jest-dom/vitest';

import { cleanup, configure } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';

import { useSessionStore } from '@shared/stores/auth-session.store';
import { mockApiServer } from './server';

configure({ asyncUtilTimeout: 10000 });
beforeAll(() => mockApiServer.listen());

afterEach(() => {
  cleanup();
  mockApiServer.resetHandlers();
  useSessionStore.getState().clear();
  document.cookie = 'td_csrf_inventory=; Max-Age=0; Path=/';
});

afterAll(() => mockApiServer.close());
