import { atLeast } from './roles.js';

describe('roles', () => {
  it('orders viewer < editor < owner', () => {
    expect(atLeast('OWNER', 'EDITOR')).toBe(true);
    expect(atLeast('EDITOR', 'EDITOR')).toBe(true);
    expect(atLeast('EDITOR', 'OWNER')).toBe(false);
    expect(atLeast('VIEWER', 'EDITOR')).toBe(false);
    expect(atLeast('VIEWER', 'VIEWER')).toBe(true);
  });
});
