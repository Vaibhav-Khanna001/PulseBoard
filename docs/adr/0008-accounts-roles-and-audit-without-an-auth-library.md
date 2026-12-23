# 0008. Accounts, roles and the audit log without an auth library

**Status:** Accepted (replaces the single admin password)

## Context

Until now one password, `ADMIN_PASSWORD`, protected every change. That suits one person, not a team: everyone shares the secret, nobody can be removed without changing it for all, and there is no record of who did what. The deployment is public, so whatever replaces it must stay safe with strangers browsing, and an instance must never be locked out for good.

## Decision

**Users and passwords.** A `users` table holds email, name, role and an scrypt hash from Node's `crypto` (N=2^17, r=8, p=1, about 0.2 s per hash, the OWASP minimum), stored with its parameters and salt so they can be raised later. Unknown emails still pay for one hash, so response times do not reveal which accounts exist.

**Tokens.** A token is `<user id>.<expiry>.<HMAC>`, signed with a key made from `ADMIN_PASSWORD` and the user's password hash. On every protected request the guard loads the user (one primary-key lookup), so:

- a removed user is out at once;
- a changed password ends that user's sessions;
- changing `ADMIN_PASSWORD` ends everyone's;
- a role change applies to the next request, with no token refresh.

Stateless JWTs were considered. They avoid the lookup but cannot be revoked before they expire without a deny list, and that deny list is the same lookup.

**Roles.** Viewer, Editor and Owner, ordered, so a check is one comparison. The global guard defaults every write to Editor, and routes opt into another level with `@MinRole()`. Reads stay public unless marked: channels, the team and the audit log need Viewer, invites and role changes need Owner. A route added later is protected without anyone remembering to protect it.

**Break-glass owner.** At start-up the `ADMIN_EMAIL` account (default `admin@pulseboard.local`) is made an Owner whose password is `ADMIN_PASSWORD`. A team can never lock itself out, and v1 deployments keep working: logging in with the password alone means that account. The API also refuses to demote or remove the last owner, under a row lock so two owners cannot demote each other at once.

**Invites.** An owner creates a single-use link that expires in 7 days. Only its SHA-256 is stored. Accepting it locks the invite row, creates the account and uses up the invite in one transaction, so a link raced from two tabs creates one account. There is no email delivery yet: the owner sends the link.

**Audit log.** Write routes carry `@Audit('monitor.deleted', …)`. A global interceptor records the actor, action, target ID and name after the handler succeeds; failed or refused requests record nothing. For deletes, which return no body, it reads the target's name first. Names are copied into the row, so the log still reads after a user or monitor is gone. Request bodies are never stored, because they can hold passwords and webhook URLs.

## Consequences

- No new dependency: about 150 lines of auth code with tests, all on `node:crypto`.
- Each protected request costs one indexed lookup. Public reads, most of the traffic, cost nothing.
- The audit entry is written after the change, not in its transaction, so a crash between the two loses the entry. That is acceptable for an operations log; a compliance log would move it into the services' transactions.
- The login lockout counts per account in memory, so each API replica counts on its own; the per-client rate limit still applies.
- Roles apply to the whole instance, not to individual monitors or groups.
