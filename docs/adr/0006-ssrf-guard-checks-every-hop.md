# 0006. The SSRF guard resolves and checks every hop

**Status:** Accepted

## Context

A monitor makes the server fetch a URL that a user typed, and so does a webhook channel. On a public deployment that is server-side request forgery: a user could point a monitor at the cloud metadata endpoint (`169.254.169.254`), at the database, or at anything else on the internal network, and read the result through response codes and errors. Checking the URL's text is not enough: a hostname can resolve to a private address, and a public URL can redirect to one.

## Decision

With `BLOCK_PRIVATE_URLS=true` (set on the public deployment):

- Before connecting, resolve the hostname and refuse it if **any** address is private, loopback, link-local, multicast or reserved. Node's `BlockList` holds the ranges and also matches IPv4-mapped IPv6 such as `::ffff:127.0.0.1`.
- Follow redirects by hand (`redirect: 'manual'`, at most 5) and apply the same check to every hop.
- Apply it to monitor targets, TCP and TLS checks, and webhook channel targets. DNS checks are exempt: they connect to nothing at the answer, they only compare it.
- `http://localhost:${PORT}` is exempt, so the built-in demo services keep working.

It is off by default, because self-hosters often monitor services on their own network.

## Consequences

- A DNS server that answers differently between the check and the connection (DNS rebinding) can still get past it. Pinning the resolved address in the HTTP client would close that gap; it is documented as a known limit.
- Redirect handling is PulseBoard's own code, so it is tested directly: blocked first hop, blocked later hop, too many redirects.
