import { parseRefCode, REF_PREFIX } from './referral.js';

describe('parseRefCode', () => {
  it('returns null for non-ref payload', () => {
    expect(parseRefCode('')).toBeNull();
    expect(parseRefCode('foo')).toBeNull();
    expect(parseRefCode('ref')).toBeNull();
    expect(parseRefCode('ref_')).toBeNull();
    expect(parseRefCode('ref_1')).toBeNull();
    expect(parseRefCode('ref_12345678901')).toBeNull();
  });

  it('returns code for valid ref_ payload 12-16 chars base62', () => {
    const code12 = '123456789012';
    expect(parseRefCode(REF_PREFIX + code12)).toBe(code12);
    const code16 = '0123456789ABCDef';
    expect(parseRefCode(REF_PREFIX + code16)).toBe(code16);
    const code14 = 'Abc123XyZ98765';
    expect(parseRefCode(REF_PREFIX + code14)).toBe(code14);
  });

  it('returns null for ref_ with code length < 12 or > 16', () => {
    expect(parseRefCode('ref_12345678901')).toBeNull();
    expect(parseRefCode('ref_12345678901234567')).toBeNull();
  });

  it('trims and accepts code with trailing space', () => {
    const code = '123456789012';
    expect(parseRefCode('ref_' + code + '  ')).toBe(code);
  });
});
