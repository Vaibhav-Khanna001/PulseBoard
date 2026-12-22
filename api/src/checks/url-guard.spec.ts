import { isPrivateAddress, privateAddressOf } from './url-guard.js';

describe('isPrivateAddress', () => {
  it.each([
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '127.0.0.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '255.255.255.255',
    '::1',
    '::',
    'fd00::1',
    'fe80::1',
    '::ffff:7f00:1',
    '::ffff:10.0.0.1',
  ])('blocks %s', (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });

  it.each(['8.8.8.8', '172.32.0.1', '140.82.112.3', '2606:4700:4700::1111'])(
    'allows %s',
    (address) => {
      expect(isPrivateAddress(address)).toBe(false);
    },
  );
});

describe('privateAddressOf', () => {
  it('checks IP literals, including bracketed IPv6', async () => {
    expect(await privateAddressOf('http://10.0.0.5:8080/x')).toBe('10.0.0.5');
    expect(await privateAddressOf('http://[::1]/')).toBe('::1');
    expect(await privateAddressOf('http://[::ffff:127.0.0.1]/')).toBe('::ffff:7f00:1');
    expect(await privateAddressOf('https://8.8.8.8/')).toBeNull();
  });

  it('resolves host names before checking them', async () => {
    expect(await privateAddressOf('http://localhost:3000/')).toMatch(/^(127\.0\.0\.1|::1)$/);
  });

  it('leaves hosts that do not resolve to fetch, which reports ENOTFOUND', async () => {
    expect(await privateAddressOf('http://does-not-exist.invalid/')).toBeNull();
  });
});
