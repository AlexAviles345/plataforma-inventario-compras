import { AuthDomainError } from '../common/errors';
import {
  adminScopeViolations,
  displayNameViolations,
  emailViolations,
  normalizeDisplayName,
  normalizeEmail,
  passwordViolations,
  sameAssignments,
  throwIfInvalid,
  throwIfOutsideAdminScope,
  validateAssignments,
  type Assignment,
} from './user-rules';

describe('email', () => {
  it('normalizes with trim and lowercase', () => {
    expect(normalizeEmail('  Admin@TechDistribution.COM ')).toBe(
      'admin@techdistribution.com',
    );
  });

  it.each(['a@b.co', 'nombre.apellido+tag@empresa.com.mx'])(
    'accepts %s',
    (email) => {
      expect(emailViolations(email)).toEqual([]);
    },
  );

  it.each(['', 'sin-arroba', 'a@b', 'a b@c.com', 'a@@b.com'])(
    'rejects %p',
    (email) => {
      expect(emailViolations(email)).toEqual([
        expect.objectContaining({ field: 'email', code: 'INVALID_EMAIL' }),
      ]);
    },
  );

  it('rejects emails longer than 254 characters', () => {
    const email = `${'a'.repeat(64)}@${'b'.repeat(186)}.com`;
    expect(emailViolations(email)).toEqual([
      expect.objectContaining({ code: 'INVALID_LENGTH' }),
    ]);
  });
});

describe('displayName', () => {
  it('trims and accepts 1 to 200 characters', () => {
    expect(normalizeDisplayName('  Ana  ')).toBe('Ana');
    expect(displayNameViolations('A')).toEqual([]);
    expect(displayNameViolations('é'.repeat(200))).toEqual([]);
  });

  it.each(['', 'x'.repeat(201)])('rejects length %#', (name) => {
    expect(displayNameViolations(name)).toEqual([
      expect.objectContaining({ field: 'displayName', code: 'INVALID_LENGTH' }),
    ]);
  });
});

describe('password', () => {
  it.each(['Ab1!xyz9', 'una frase bastante larga', 'x'.repeat(7) + 'y'])(
    'accepts %p',
    (password) => {
      expect(passwordViolations(password)).toEqual([]);
    },
  );

  it('counts characters, not bytes, and keeps spaces', () => {
    expect(passwordViolations('ñandú🔒xy')).toEqual([]);
    expect(passwordViolations(' abc12 ')).toEqual([
      expect.objectContaining({ code: 'INVALID_LENGTH' }),
    ]);
  });

  it.each(['1234567', 'x'.repeat(129)])('rejects length %#', (password) => {
    expect(passwordViolations(password)).toEqual([
      expect.objectContaining({ field: 'password', code: 'INVALID_LENGTH' }),
    ]);
  });

  it.each(['password', 'PassWord123', '12345678', 'qwertyuiop', 'zzzzzzzzzz'])(
    'rejects the common password %p',
    (password) => {
      expect(passwordViolations(password)).toEqual([
        expect.objectContaining({ code: 'COMMON_PASSWORD' }),
      ]);
    },
  );

  it('never echoes the password in the message', () => {
    const [detail] = passwordViolations('password123');
    expect(detail.message).not.toContain('password123');
  });
});

describe('validateAssignments', () => {
  it('accepts the role matrix and sorts by system', () => {
    expect(
      validateAssignments([
        { system: 'PURCHASES', role: 'PURCHASES_AGENT' },
        { system: 'INVENTORY', role: 'ADMIN' },
      ]),
    ).toEqual({
      assignments: [
        { system: 'INVENTORY', role: 'ADMIN' },
        { system: 'PURCHASES', role: 'PURCHASES_AGENT' },
      ],
      details: [],
    });
  });

  it('allows an empty list', () => {
    expect(validateAssignments([])).toEqual({ assignments: [], details: [] });
  });

  it('reports each problem with its client path', () => {
    const { details } = validateAssignments([
      { system: 'INVENTORY', role: 'PURCHASES_AGENT' },
      { system: 'BILLING', role: 'ADMIN' },
      { system: 'PURCHASES', role: 'ADMIN' },
      { system: 'PURCHASES', role: 'PURCHASES_AGENT' },
    ]);
    expect(details.map(({ field, code }) => [field, code])).toEqual([
      ['assignments[0].role', 'ROLE_NOT_ALLOWED_FOR_SYSTEM'],
      ['assignments[1].system', 'INVALID_SYSTEM'],
      ['assignments[3].system', 'DUPLICATE_SYSTEM'],
    ]);
  });

  it('compares assignments regardless of order', () => {
    const a = [
      { system: 'INVENTORY', role: 'ADMIN' },
      { system: 'PURCHASES', role: 'ADMIN' },
    ] as const;
    expect(sameAssignments([...a], [a[1], a[0]])).toBe(true);
    expect(
      sameAssignments([...a], [{ system: 'INVENTORY', role: 'ADMIN' }]),
    ).toBe(false);
  });
});

describe('throwIfInvalid', () => {
  it('raises a 400 VALIDATION_ERROR with every detail', () => {
    const details = [{ field: 'email', code: 'INVALID_EMAIL', message: 'x' }];
    expect(() => throwIfInvalid(details)).toThrow(
      expect.objectContaining({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        details,
      }) as AuthDomainError,
    );
    expect(() => throwIfInvalid([])).not.toThrow();
  });
});

describe('admin scope', () => {
  const purchasesAdmin = ['PURCHASES'] as const;
  const both = ['INVENTORY', 'PURCHASES'] as const;
  const inventoryManager: Assignment = {
    system: 'INVENTORY',
    role: 'INVENTORY_MANAGER',
  };
  const inventoryAdmin: Assignment = { system: 'INVENTORY', role: 'ADMIN' };
  const purchasesAgent: Assignment = {
    system: 'PURCHASES',
    role: 'PURCHASES_AGENT',
  };
  const purchasesAdminRole: Assignment = { system: 'PURCHASES', role: 'ADMIN' };
  const codes = (details: { code: string }[]) => details.map((d) => d.code);

  it('lets a full admin change anything', () => {
    expect(
      adminScopeViolations({
        scope: both,
        current: [inventoryManager],
        next: [inventoryAdmin, purchasesAdminRole],
        accountFieldsChanged: true,
      }),
    ).toEqual([]);
  });

  it('rejects creating assignments in a system the actor does not administer', () => {
    expect(
      codes(
        adminScopeViolations({
          scope: purchasesAdmin,
          current: [],
          next: [inventoryAdmin, purchasesAgent],
          accountFieldsChanged: false,
        }),
      ),
    ).toEqual(['SYSTEM_NOT_ADMINISTERED']);
  });

  it('allows changing only the administered system and keeps the other intact', () => {
    expect(
      adminScopeViolations({
        scope: purchasesAdmin,
        current: [inventoryManager, purchasesAgent],
        next: [inventoryManager, purchasesAdminRole],
        accountFieldsChanged: false,
      }),
    ).toEqual([]);
    expect(
      adminScopeViolations({
        scope: purchasesAdmin,
        current: [inventoryManager],
        next: [inventoryManager, purchasesAgent],
        accountFieldsChanged: false,
      }),
    ).toEqual([]);
  });

  it.each([
    ['promoting', [inventoryManager], [inventoryAdmin]],
    ['removing', [inventoryManager, purchasesAgent], [purchasesAgent]],
    ['adding', [purchasesAgent], [inventoryManager, purchasesAgent]],
  ])('rejects %s an assignment outside the scope', (_label, current, next) => {
    expect(
      adminScopeViolations({
        scope: purchasesAdmin,
        current,
        next,
        accountFieldsChanged: false,
      }),
    ).toEqual([
      {
        field: 'assignments',
        code: 'SYSTEM_NOT_ADMINISTERED',
        message: 'No administras el sistema INVENTORY',
      },
    ]);
  });

  it('protects account fields of users that belong to other systems', () => {
    expect(
      codes(
        adminScopeViolations({
          scope: purchasesAdmin,
          current: [inventoryManager, purchasesAgent],
          next: [inventoryManager, purchasesAgent],
          accountFieldsChanged: true,
        }),
      ),
    ).toEqual(['USER_OUTSIDE_ADMIN_SCOPE']);
    expect(
      adminScopeViolations({
        scope: purchasesAdmin,
        current: [purchasesAgent],
        next: [purchasesAgent],
        accountFieldsChanged: true,
      }),
    ).toEqual([]);
  });

  it('denies everything with an empty scope', () => {
    expect(
      codes(
        adminScopeViolations({
          scope: [],
          current: [],
          next: [purchasesAgent],
          accountFieldsChanged: false,
        }),
      ),
    ).toEqual(['SYSTEM_NOT_ADMINISTERED']);
  });

  it('lets only console users grant or remove console access', () => {
    const change = (actor: boolean, current: boolean, next: boolean) =>
      codes(
        adminScopeViolations({
          scope: both,
          current: [purchasesAgent],
          next: [purchasesAgent],
          accountFieldsChanged: false,
          console: { actor, current, next },
        }),
      );
    expect(change(false, false, true)).toEqual(['CONSOLE_NOT_ADMINISTERED']);
    expect(change(false, true, false)).toEqual(['CONSOLE_NOT_ADMINISTERED']);
    expect(change(true, false, true)).toEqual([]);
    expect(change(true, true, false)).toEqual([]);
  });

  it('protects account fields of console users from system-only admins', () => {
    const edit = (actor: boolean) =>
      codes(
        adminScopeViolations({
          scope: purchasesAdmin,
          current: [purchasesAgent],
          next: [purchasesAgent],
          accountFieldsChanged: true,
          console: { actor, current: true, next: true },
        }),
      );
    expect(edit(false)).toEqual(['USER_OUTSIDE_ADMIN_SCOPE']);
    expect(edit(true)).toEqual([]);
    expect(
      adminScopeViolations({
        scope: purchasesAdmin,
        current: [purchasesAgent],
        next: [purchasesAdminRole],
        accountFieldsChanged: false,
        console: { actor: false, current: true, next: true },
      }),
    ).toEqual([]);
  });

  it('throws 403 FORBIDDEN only when there are violations', () => {
    expect(() =>
      throwIfOutsideAdminScope([
        { field: 'account', code: 'USER_OUTSIDE_ADMIN_SCOPE', message: 'x' },
      ]),
    ).toThrow(
      expect.objectContaining({
        statusCode: 403,
        code: 'FORBIDDEN',
      }) as AuthDomainError,
    );
    expect(() => throwIfOutsideAdminScope([])).not.toThrow();
  });
});
