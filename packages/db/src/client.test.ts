import { getPrisma } from './client.js';

describe('db client', () => {
  it('getPrisma returns singleton', () => {
    const a = getPrisma();
    const b = getPrisma();
    expect(a).toBe(b);
  });
});
