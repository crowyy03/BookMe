import { buildBookingIdempotencyKey } from './idempotency.js';

describe('buildBookingIdempotencyKey', () => {
  it('builds key with prefix and all parts', () => {
    const key = buildBookingIdempotencyKey(
      'user1',
      'master1',
      'service1',
      new Date(1708000000000)
    );
    expect(key).toContain('create_booking:');
    expect(key).toContain('user1');
    expect(key).toContain('master1');
    expect(key).toContain('service1');
    expect(key).toContain('1708000000000');
  });

  it('same inputs produce same key', () => {
    const d = new Date(1708000000000);
    expect(
      buildBookingIdempotencyKey('u', 'm', 's', d)
    ).toBe(buildBookingIdempotencyKey('u', 'm', 's', d));
  });
});
