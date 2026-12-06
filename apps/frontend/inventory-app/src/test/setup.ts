import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';

import { useSessionStore } from '@/app/session/store';
import { mockApiServer } from '@/test/server';

beforeAll(() => mockApiServer.listen());

afterEach(() => {
  cleanup();
  mockApiServer.resetHandlers();
  useSessionStore.getState().clear();
  document.cookie = 'td_csrf=; Max-Age=0; Path=/';
});

afterAll(() => mockApiServer.close());
