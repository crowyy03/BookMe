import { parseRefCode, REF_PREFIX } from '@booking/core';

describe('start ref payload', () => {
  it('parses ref_<code> and returns code of 12-16 chars', () => {
    const code = 'Abc123XyZ98765';
    expect(parseRefCode(REF_PREFIX + code)).toBe(code);
  });

  it('returns null for invalid or short code', () => {
    expect(parseRefCode(REF_PREFIX + 'short')).toBeNull();
    expect(parseRefCode('other')).toBeNull();
  });
});
