# Milestone 1: people, permissions and the public site

What it adds: the database, invites, three ways back in, permissions, feature flags, the GraphQL layer, the UI kit, the
shell, the public pages, and Admin → People and Flags.

The contract is `contracts/graphql`, `internal/domain` and `internal/ports` in `apps/api`, and the REST table below. Only
the lead changes them. If something is missing or wrong, say so in your report and work around it in your own folder.

## Done when

- A student gets back in on a new device both ways: e-mail and password, and a code from a device that is signed in.
- Somebody who was not invited cannot get in.
- A student cannot read another person's rows, and an editor cannot act outside their courses, through the API and in SQL.
- Welcome and Not found match the old app. Public pages have all their text without JavaScript.
- Public pages get full marks from Lighthouse for search engines and accessibility, and at least 95 for speed.

## Rules of signing in

| Topic            | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session          | 180 days. Renewed at most once an hour while in use. Only the hash of its token is stored. At most 2 for each person, so 2 devices: one more ends the one used longest ago, and is never refused. Signing in again in the same browser takes the place of the session it had. Those that ran out are deleted                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Personal invite  | 14 days, one use, tied to an e-mail address. Opening it asks for a name and a new password. The address then counts as confirmed. If it has an account already, the link sets the new password there, ends every other way in, gives the courses, and signs in. An account that was not confirmed also gets the new name: somebody else may have made it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Class link       | Asks for a name, an e-mail address and a password, and lets the person in at once. The address is marked as not confirmed (`emailConfirmed: false`), because nothing proves whose it is. With an address that has an account, the password has to be that account's (`WRONG_PASSWORD` otherwise): it signs in and gives the courses, and nothing else changes. The rules for a new password are applied before the address is looked up, so that a refused field says nothing about who has an account. 1 to 500 uses, 1 to 90 days. Somebody who already has all its courses takes no use. Off when `open_class_links` is off                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Sign-in link     | Made by the owner for one existing person, for a forgotten password. 24 hours, one use. Asks for a new password, ends every other way in, and signs in. It does not confirm the address                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Device code      | Made on a signed-in device. 8 characters, 5 minutes, one use. Shown as `ABCD-EFGH`; dashes and case are ignored. Making a new one ends the one before and deletes it. Signing out ends it, and so does losing a session to a third device: it may still be on a screen left behind                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Password         | 8 to 128 characters of any kind, spaces included. Not a very common one (`common`), and not the person's own address or the part before the `@` (`own_address`). Nothing is cut off or trimmed. It is brought to one Unicode form (NFC) where the request is read, before anything counts its characters or hashes it. Stored as argon2id with 19 MiB, 2 rounds, 1 lane, a salt of 16 bytes and a hash of 32, in a table that only `courseflow_auth` can reach. At most 2 are worked on at once: the server has 512 MB. The others wait up to 10 seconds, or less when a request has under 12 of its 25 seconds left, then `TOO_MANY_REQUESTS` with a wait of 3 to 15 seconds, picked at random so that they do not all come back together. Turns go round the callers' networks, one each, so a caller who sends many waits for their own and not everybody else for them. At most 200 wait, 60 of them for one caller; more are refused at once. When all places are taken and a caller with nobody waiting comes, the newest of the longest queue makes room. Never hashed inside a transaction |
| Changing it      | Needs the current one, in Settings. Ends every other way in, and keeps the session it was changed from                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Wrong passwords  | In 15 minutes: 10 for one address from one caller, 50 for one address from everywhere, 100 from one caller over all addresses. All three are taken before the password is compared, and given back when it was right. One that is refused gives back those already taken. The same for signing in, a class link with a known address, changing the password and deleting the account. An address without an account gives the same answer after the same work                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Owner code       | `OWNER_SETUP_CODE`, at least 16 characters. With no owner yet it makes one, with an address, a name and a password. Later it sets a new password for the first owner, ends their other ways in, and signs them in. Every use is in the audit log                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Wrong codes      | In 15 minutes, 20 for device codes and 5 for the owner code, for each caller and counted apart: a whole campus can share one address, and 20 guesses are nothing against 8 characters that last 5 minutes. A try is taken before the code is compared and given back when it was right. Links are too long to guess, so wrong ones are not counted: they would lock out everybody on a shared network. A caller is an IPv4 address, or the /64 of an IPv6 one. When the tries are taken by codes still being checked, the API waits up to 3 seconds for one to come back. `Retry-After` is the true wait                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Suspended        | Every way in answers `SUSPENDED`, only after the secret was right                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Audit            | Every owner action, and every use of the owner code. Ids only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Requests         | 300 a minute for each person signed in, in bursts of 60. 3,000 a minute for each address, in bursts of 600: a whole campus can share one. Reports from the browser (`/client-logs`): also 30 a minute for each address, in bursts of 10. Over a limit: `TOO_MANY_REQUESTS` with `Retry-After`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Time             | The API gives a request up after 25 seconds, before the server stops writing at 30: 500 `INTERNAL`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Names and labels | No control characters, and none that hide or reorder text (`format`). The two joiners that Indian scripts and emoji need are allowed. At least one character has to be visible                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

Settled while building: the owner may invite an address that already has an account. An owner cannot suspend, remove or
sign out themselves in Admin (`CONFLICT`). A wrong owner code or device code answers `LINK_UNKNOWN`.

A class link that is used up answers `LINK_USED`, also to its members: they come back with their password.

"Every other way in" means the person's sessions, device codes, open sign-in links and open personal invites. Whoever sets
a password has shown that they are the person, and whoever got in before may not have been.

One exception keeps a squatter from locking the real person out. Somebody whose address is **not confirmed** and who acts
on their own account (new password, sign out everywhere, delete) ends no personal invite: it was sent to whoever the
address belongs to, and that may be somebody else. What the owner does to a person still ends all of them.

An e-mail address holds printable ASCII characters only. Two addresses that look alike would otherwise be two accounts.

Deleting the own account is the one place that does not read the hash again under the lock: that role cannot see hashes.
It asks again whether the session still runs, which a password changed elsewhere has ended.

A password is compared, or a new one hashed, before the transaction that uses the answer. That transaction holds the person
and reads the stored hash again: when it is not the one that was compared, the answer is `WRONG_PASSWORD`. So a password that
has just been changed cannot let anybody in.

Signing out everywhere, suspending and removing also end every open way back in without the password. Whoever is signing in
at that moment is signed out too. So is a request that already passed the session check: making a device code, making an
invite or a sign-in link, changing the password and deleting the own account look at the viewer's own session again under
the person's lock, and answer `SIGNED_OUT` when it is gone. Other changes that were already on their way may still finish,
as if they had come a moment earlier. The password itself stays, and a stolen session cannot change it.

When an owner signs out everywhere, is suspended or is removed, the sign-in links they made for others end too, because
Admin does not list those. Personal invites and class links they made stay: the owner sees them there and can revoke them.

Somebody who sends more than 50 requests a second can use up the allowance of the address they share, and others there wait
until it stops. Any limit by address has this. The limit for each person only keeps ordinary use, and a page that asks in a
loop, from getting that far.

A new link can be read only once, so it stays on the owner's screen until they press Done, whatever else they do there. Only
a link that has stopped working goes by itself.

Signing in never says whether an address has an account. Somebody with an open class link can find out, by trying to join
with the address: without e-mail there is no way to hide it. Every link opens a page with a button, and the secret is after the
`#`, so it reaches no server log and a chat preview cannot spend it.

## REST

All under `/api/v1`. A refusal has the body of `Problem`: `code`, `message`, `requestId`, `fields`. Everything that changes
something needs a JSON body and an `Origin` that is the site's own (`FOREIGN_ORIGIN`, 403).

| Address                     | Body                                                   | Answer                                                                                                                                                                               |
| --------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /session`              |                                                        | 200 `{ "signedIn": bool }`                                                                                                                                                           |
| `POST /session`             | `{ email, password }`                                  | 204 and the cookie. 403 `WRONG_PASSWORD` for an unknown address or a wrong password                                                                                                  |
| `PUT /password`             | `{ currentPassword, newPassword }`                     | 204. Signed in only                                                                                                                                                                  |
| `DELETE /session`           |                                                        | 204, and the cookie is gone. Also 204 when signed out                                                                                                                                |
| `DELETE /sessions`          |                                                        | 204. Signs this person out everywhere                                                                                                                                                |
| `POST /invites/look`        | `{ token }`                                            | 200 `{ "kind": "personal"\|"class"\|"sign_in", "displayName": string\|null, "email": string\|null }`                                                                                 |
| `POST /invites/accept`      | `{ token, password, email?, displayName?, timeZone? }` | 204 and the cookie. `email` is for class links only, where it is needed. `displayName` and `timeZone` are needed for class links and personal invites, and ignored for sign-in links |
| `POST /device-links`        | `{}`                                                   | 201 `{ "code": "ABCD-EFGH", "expiresAt": time, "secondsLeft": 300 }`. Signed in only                                                                                                 |
| `POST /device-links/redeem` | `{ code }`                                             | 204 and the cookie                                                                                                                                                                   |
| `POST /owner/session`       | `{ code, password, email?, displayName?, timeZone? }`  | 204 and the cookie. 409 `OWNER_DETAILS_NEEDED` when there is no owner yet and the address or name is missing                                                                         |
| `DELETE /account`           | `{ password }`                                         | 204. The person's own password (`WRONG_PASSWORD`). The last owner gets `CONFLICT`                                                                                                    |

Codes: `SIGNED_OUT` 401, `NOT_ALLOWED` 403, `FOREIGN_ORIGIN` 403, `SUSPENDED` 403, `FEATURE_OFF` 403, `NOT_FOUND` 404,
`LINK_UNKNOWN` 404, `LINK_USED` 410, `LINK_EXPIRED` 410 (also when revoked), `CONFLICT` 409, `OWNER_DETAILS_NEEDED` 409,
`WRONG_PASSWORD` 403,
`INVALID_INPUT` 400 or 422, `TOO_MANY_REQUESTS` 429 with `Retry-After`.

`fields` is a list of `{ "field": …, "rule": … }`, in REST and in GraphQL's `extensions.fields` alike. `field` is the path of
the input, such as `people[3].email`. `rule` is one of `required`, `min`, `max`, `email`, `timezone`, `unknown`, `unique`,
`format`, `common` and `own_address`. Neither holds what was typed.

GraphQL is `POST /api/graphql` with `{ "extensions": { "persistedQuery": { "version": 1, "sha256Hash": … } },
"variables": …, "operationName": … }`. The API knows the operations from `operations.json`, which the website's generator
writes to `apps/api/internal/adapters/inbound/graphqlapi/operations.json`. Only a `devtools` build also accepts `query`.
The status is 200, or 401 with `SIGNED_OUT`. A body that cannot be read, and a batch, answer 400 with `INVALID_INPUT`.

The cookie is `__Host-courseflow` (`courseflow` when `COOKIE_SECURE=false`, for local use): HttpOnly, SameSite=Lax, path `/`.

## Pages

| Address                                   | What it is                                                                             |
| ----------------------------------------- | -------------------------------------------------------------------------------------- |
| `/`                                       | Welcome. The old `#/…` addresses are sent to their new ones in the browser             |
| `/courses`, `/courses/<id>`               | The 11 courses, and one with its lectures                                              |
| `/syllabus/<id>`                          | A syllabus with its units and topics                                                   |
| `/sign-in`                                | E-mail and password, another device, and the owner code                                |
| `/join#<token>`                           | Any invite or sign-in link                                                             |
| `/device#<code>`                          | What the QR code opens                                                                 |
| `/settings`                               | For now only "Account": change the password, add a device, sign out everywhere, delete |
| `/admin`, `/admin/people`, `/admin/flags` | Owner only                                                                             |

## Who builds what

Rounds A and B are done: they built all of this with Google in the place of passwords. Round C replaces it.

### Round C: passwords, in the place of Google

| Agent                  | Work                                                                                                              |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `api-builder-core`     | `internal/domain`, `internal/app`: rules for passwords, `SignIn`, `ChangePassword`, the other ways in; Google out |
| `api-builder-platform` | Migration, stores, argon2id, REST, the limits, `SITE_PROXY_SECRET`, the `settings` command; Google out            |
| `web-builder-app`      | Sign-in, join and Settings pages, generated types, texts; Google out                                              |
| `web-builder-ui`       | A password field in the UI kit; Admin → People: "not confirmed", and the words of the sign-in link                |

## Working at the same time

- In a fresh worktree: `mise trust`, `mise exec -- pnpm install --frozen-lockfile`, `mise run typegen`. Not
  `mise run setup`: git hooks are shared between worktrees.
- Ports are shared too. Only the agent whose task says so may use `mise run dev`, `up`, `test:e2e`, `test:languages` or
  `test:parity`. `mise run test:db` starts its own database and is always fine.

## Where it runs

The website is plain files on Vercel, which passes `/api/*` on to the API on Render. The browser only knows the site's
address.

- Vercel adds `X-Site-Proxy-Secret` to each request. With `SITE_PROXY_SECRET` set (at least 32 characters), the API refuses
  everything without the right value (403 `NOT_ALLOWED`), except `/healthz` and `/readyz`. It is compared in constant time.
- Only then is the first address in `X-Forwarded-For` the visitor's. Vercel overwrites what a visitor sends there, and
  every proxy after it adds to the end. Without the setting `TRUSTED_PROXIES` decides, as in Docker on one computer.
- `SITE_PROXY_SECRET` is required when `SITE_URL` is not this computer.
- A database at Supabase has to be reached with encryption (`sslmode=require` or stricter) and not through the transaction
  pooler (port 6543), which cannot keep the locks that migrations need.
- `api settings` checks all settings and connects to the database once. It changes nothing and prints no value.
