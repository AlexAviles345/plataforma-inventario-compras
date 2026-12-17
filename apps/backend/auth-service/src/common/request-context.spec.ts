import { resolveRequestId } from './request-context';

describe('resolveRequestId', () => {
  it('keeps a canonical UUID, normalized to lowercase', () => {
    expect(resolveRequestId(' 4A037DAC-A9F1-4F91-94D7-B926FB395BE6 ')).toBe(
      '4a037dac-a9f1-4f91-94d7-b926fb395be6',
    );
  });

  it.each([undefined, '', 'abc', ['x'], 'a'.repeat(36)])(
    'generates a new UUID for %p',
    (raw) => {
      expect(resolveRequestId(raw)).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    },
  );
});
