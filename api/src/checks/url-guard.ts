import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

// Addresses a public deployment must never fetch: private networks, loopback,
// link-local (including the cloud metadata endpoint 169.254.169.254), and the like.
// BlockList matches IPv4-mapped IPv6 (::ffff:127.0.0.1) against the IPv4 rules itself.
const blocked = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['224.0.0.0', 3], // multicast and reserved, up to 255.255.255.255
] as const) {
  blocked.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  blocked.addSubnet(network, prefix, 'ipv6');
}

export function isPrivateAddress(address: string): boolean {
  return blocked.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');
}

/**
 * Returns the first private address the URL's host resolves to, or null.
 * A host that does not resolve returns null, so fetch then fails with the real
 * cause (ENOTFOUND).
 *
 * shortcut: the address is checked before fetch resolves it again, so a DNS
 * server that answers differently a moment later (DNS rebinding) can get past it;
 * pin the checked address in a custom undici dispatcher if that ever matters.
 */
export async function privateAddressOf(url: string): Promise<string | null> {
  const host = new URL(url).hostname.replace(/^\[(.*)\]$/, '$1');
  const addresses = isIP(host)
    ? [host]
    : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  return addresses.find(isPrivateAddress) ?? null;
}
