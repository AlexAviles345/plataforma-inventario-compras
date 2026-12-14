import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PwaStatus } from '@/app/PwaStatus';

describe('estado PWA', () => {
  afterEach(() => vi.restoreAllMocks());

  it('avisa cuando el navegador queda sin conexión', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<PwaStatus />);
    expect(screen.getByRole('status')).toHaveTextContent('Sin conexión');
  });

  it('anuncia cuando se restablece la conexión', async () => {
    let online = false;
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
    render(<PwaStatus />);

    online = true;
    window.dispatchEvent(new Event('online'));

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Conexión restablecida',
      ),
    );
  });
});
