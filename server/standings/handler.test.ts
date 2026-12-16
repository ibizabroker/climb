import { describe, expect, it } from 'vitest';
import { addressBlock } from './handler.js';

describe('addressBlock', () => {
  it('leaves an IPv4 address alone', () => {
    expect(addressBlock('203.0.113.7')).toBe('203.0.113.7');
  });

  it('counts every address of one IPv6 /64 as one, however it is written', () => {
    const block = '2001:db8:1:2::/64';
    expect(addressBlock('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe(block);
    expect(addressBlock('2001:0db8:0001:0002::1')).toBe(block);
    expect(addressBlock('2001:db8:1:2::')).toBe(block);
    expect(addressBlock('2001:db8:1:3::1')).not.toBe(block);
  });

  it('reads the IPv4 address out of a mapped one and folds a short IPv6 address', () => {
    expect(addressBlock('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(addressBlock('::1')).toBe('0:0:0:0::/64');
    expect(addressBlock('fe80::1')).toBe('fe80:0:0:0::/64');
  });
});
