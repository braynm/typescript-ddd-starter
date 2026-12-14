# TypeScript DDD starter

A starting point for a TypeScript HTTP API, organized the way domain-driven design (DDD) suggests: the business rules sit in the middle, and the database and the web framework stay at the edges.

It is for people who want that structure without a framework doing it for them. There are no decorators and no dependency injection library. Everything is plain functions and plain objects, so you can read every line that runs.

**New to DDD?** You do not need to know it to start. Follow the quick start, then read the docs in the order listed under [Where to read next](#where-to-read-next). Each page explains its words before it uses them.

## What you get

- **Two example modules to copy.** `order` is a rich one, with states and rules. `catalog` is a thin one. `order` gets its prices from `catalog` without importing it.
- **Rules that are checked for you.** Lint rules fail the build when one layer imports a layer it should not know.
- **Errors you can see in the types.** A function that can fail says so in its return type. Nothing is thrown for an expected failure.
- **Tests against a real database.** The test suite starts its own Postgres in Docker.
- **Production plumbing.** Configuration, JSON logs with redaction, request ids, a health check, token authentication, and a clean shutdown.

## Quick start

You need three things installed:

- [Node.js](https://nodejs.org) 22.9 or newer. Check with `node -v`.
- [pnpm](https://pnpm.io). Run `corepack enable` once and Node provides it.
- [Docker](https://www.docker.com/products/docker-desktop/), running. Check with `docker info`.

Get the code. `my-api` is the folder it lands in, so pick your own name:

```sh
git clone https://github.com/braynm/typescript-ddd-starter.git my-api
cd my-api
```

Then, in the project folder:

```sh
pnpm install                  # downloads the dependencies
cp .env.example .env          # your local settings
```

Open `.env` and replace the `JWT_SECRET` placeholder with a long random value. `openssl rand -base64 48` prints one. The server refuses to start on the placeholder, because anyone can read it in the example file. The other settings work as they are.

```sh
docker compose up -d          # starts Postgres on localhost:5440
pnpm db:migrate               # creates the tables
pnpm dev                      # starts the API on http://localhost:3000
```

When the server is up, it prints a line like this:

```json
{"level":"info","msg":"server.started","port":3000}
```

In a second terminal, check that it answers:

```sh
curl localhost:3000/health
# {"ok":true}
```

Something went wrong? See [Troubleshooting](docs/troubleshooting.md).

### Try the API

Every route under `/api` needs a token. The token says who the user is and which organization they act for. An organization is a company or a team that uses the application, and each one sees only its own data.

The starter has no login screen, so `pnpm token` prints a development token for a demo user in a demo organization. It is valid for one hour. `pnpm token` reads the same `.env` file as the server, so the server accepts what it prints.

```sh
TOKEN=$(pnpm -s token)
AUTH="authorization: Bearer $TOKEN"
JSON='content-type: application/json'

# 1. Add a product to the catalog
curl -s localhost:3000/api/products -H "$AUTH" -H "$JSON" \
  -d '{"sku":"WIDGET-1","name":"Widget","priceCents":1250}'

# 2. Open an order. The response contains its id.
curl -s localhost:3000/api/orders -H "$AUTH" -H "$JSON" -d '{"reference":"PO-1001"}'

# 3. Paste the id from step 2 here
ORDER=paste-the-id-here

# 4. Add a line by SKU, the product's code. The price comes from the catalog.
curl -s localhost:3000/api/orders/$ORDER/lines -H "$AUTH" -H "$JSON" \
  -d '{"sku":"WIDGET-1","quantity":2}'

# 5. Place the order
curl -s -X POST localhost:3000/api/orders/$ORDER/place -H "$AUTH"
```

Every response under `/api` has one of two shapes. Success:

```json
{ "data": { "id": "…", "status": "placed", "totalCents": 2500 } }
```

Failure, for example adding a line to an order that is already placed:

```json
{ "error": { "code": "OrderNotDraft", "message": "Order … is placed, and only a draft can change" } }
```

### Routes

| Method and path | What it does | Errors |
|---|---|---|
| `GET /health` | Checks the database. No token needed. | 503 |
| `GET /api/products` | Lists the organization's products | |
| `POST /api/products` | Adds a product | 409 `SkuTaken` |
| `PUT /api/products/:id/price` | Changes a price | 404 `ProductNotFound` |
| `GET /api/orders` | Lists the organization's orders | |
| `POST /api/orders` | Opens a draft order | 409 `OrderReferenceTaken` |
| `GET /api/orders/:id` | Shows one order | 404 `OrderNotFound` |
| `POST /api/orders/:id/lines` | Adds a line to a draft | 404, 409 `OrderNotDraft`, 409 `SkuAlreadyOnOrder`, 422 `UnknownSku` |
| `POST /api/orders/:id/place` | Places a draft | 404, 409 `OrderNotDraft`, 409 `EmptyOrder` |
| `POST /api/orders/:id/cancel` | Cancels a draft or a placed order | 404 |

Every route under `/api` answers 401 without a valid token and 400 for input it cannot read. A body that is too large answers 413 `PayloadTooLarge`. A save that lost a race with another request answers 409 `OrderConflict`.

## Where to read next

Read these in order. Pages 1 to 5 take a few minutes each. Page 6 is an exercise that takes an afternoon.

| Page | What you learn |
|---|---|
| [1. Concepts](docs/concepts.md) | The words (domain, use case, port, repository, aggregate) in plain language, each with the file that shows it |
| [2. One request, step by step](docs/one-request.md) | A real request followed through every file it touches |
| [3. Patterns](docs/patterns.md) | The parts that look unusual at first: `Result`, `yield*`, branded types, functions that take their dependencies |
| [4. The two modules](docs/modules.md) | What `order` and `catalog` each show, and how one module talks to another |
| [5. Testing](docs/testing.md) | What each kind of test covers and how to run them |
| [6. Add a module](docs/add-a-module.md) | A guided exercise: build your own module by following `catalog` |
| [Troubleshooting](docs/troubleshooting.md) | Common errors and their fixes |

## The folders

```
src/
  main.ts            starts the server, and shuts it down on a signal or a crash
  shutdown.ts        the steps of a shutdown, in order
  app.ts             the Express app: middleware, then each module's routes
  container.ts       builds the real adapters once, at boot: database, logger, repositories
  use-cases.ts       builds every module's use cases, and connects modules to each other
  config.ts          reads the environment
  modules/
    order/           the rich example
      domain/        the rules: types and pure functions
      application/   the use cases, and what they need from the outside (ports)
      infra/         the database code
      http/          the routes
    catalog/         the thin example, same four folders
  shared/            code every module may use: logger, database helpers, HTTP helpers, token check
    db/schema/       the tables, one file per module
test/                test helpers: in-memory fakes, builders, the test database
drizzle/             generated SQL migrations
docs/                the pages listed above
```

## The one rule

Inside a module, a folder may import the folders to its left, and never the ones to its right:

```
domain  <-  application  <-  infra
                         <-  http
```

So the rules in `domain/` know nothing about Postgres or Express. You can read them, test them, and change them without either. `pnpm lint` fails when an import breaks this, with a message that says which rule it broke. [Concepts](docs/concepts.md) explains why this is worth the effort.

## Scripts

| Script | What it does |
|---|---|
| `pnpm dev` | Runs the server and restarts it when a file changes |
| `pnpm check` | Type check, lint, format check, and all tests. Run it before you push. |
| `pnpm test` | All tests |
| `pnpm test:unit` | The tests that need no Docker |
| `pnpm test:db` | The tests that run against Postgres in Docker |
| `pnpm test:watch` | Reruns unit tests when a file changes |
| `pnpm typecheck` | Checks the types, without running anything |
| `pnpm lint` | ESLint, including the layer rules |
| `pnpm format` | Rewrites files to the project's style |
| `pnpm format:check` | Says which files are not in that style, and changes nothing |
| `pnpm db:generate` | Writes a migration from the table definitions |
| `pnpm db:migrate` | Applies migrations to the database in `DATABASE_URL` |
| `pnpm token [userId] [organizationId]` | Prints a development token |
| `pnpm build` | Bundles the server into `dist/` |
| `pnpm start` | Runs the built server. It reads real environment variables, not the `.env` file. |

## Stack

| Part | Choice |
|---|---|
| Runtime | Node.js 22.9 or newer, ES modules |
| Language | TypeScript, strict |
| HTTP | Express 5 |
| Validation | Zod 4 |
| Errors as values | better-result |
| Database | PostgreSQL 17, Drizzle ORM, node-postgres |
| Tokens | jose (HS256 JWT) |
| Tests | Vitest, Supertest, Testcontainers |
| Tooling | pnpm, ESLint, Prettier, esbuild, tsx |

Drizzle is pinned to `1.0.0-rc.6`, a release candidate. The code uses APIs that exist only in 1.0. Upgrade on purpose when 1.0 is released.

## What is left out

These are choices each application should make for itself. The starter leaves them out on purpose.

- **A user store and login.** The token check accepts any token that is signed with `JWT_SECRET`, names the issuer and audience in `JWT_ISSUER` and `JWT_AUDIENCE`, has not expired, and was issued less than `JWT_MAX_AGE_SECONDS` ago (one day unless you set it). A real app gets tokens from an identity provider, or signs them in a login use case. See [Tokens from an identity provider](#tokens-from-an-identity-provider).
- **A membership check on each request.** Nothing revokes a token. It stays valid until it expires or is a day old, even if the user was removed from the organization. `src/shared/access/load-principal.ts` marks where that check goes.
- **Roles and permissions.** Every signed-in user of an organization can do everything in it.
- **CORS, rate limiting, security headers, and TLS.** Add them in the app, or in a proxy in front of it. The starter runs behind any proxy or CDN.
- **A Dockerfile and deployment.** `pnpm build` and `pnpm start` are what a container would run. Run `pnpm db:migrate` as a deploy step.
- **OpenAPI.** The Zod schemas in each module's `http/schema.ts` are the place to generate it from.
- **A queue, events, and an outbox.** Modules call each other directly, in the same process.
- **Pagination.** The list routes return everything.
- **Multiple currencies.** `Money` is a whole number of cents in one currency.

### Tokens from an identity provider

The starter verifies tokens with HS256. With HS256 one secret both signs and verifies, so the API holds the key that makes tokens. That is fine while the API signs its own tokens.

Most identity providers work differently. They sign with a private key that never leaves them, and publish the matching public keys at a URL. To verify such tokens, change `src/shared/access/verify-token.ts`: build a key set from that URL, and name the provider's algorithm.

```ts
import { createRemoteJWKSet, errors, jwtVerify } from 'jose'

// In place of the key made from the secret. jose fetches the public keys and caches them.
const keys = createRemoteJWKSet(new URL(jwksUrl))

await jwtVerify(token, keys, {
  algorithms: ['RS256'], // or ['EdDSA'], whichever your provider signs with
  issuer,
  audience,
  clockTolerance: '30s',
  currentDate: clock.now(),
  maxTokenAge: maxAgeSeconds,
  requiredClaims: ['exp', 'iat', 'sub']
})
```

`jwksUrl` replaces `secret` in `TokenRules`, so `JWT_SECRET` in `src/config.ts` becomes a setting for that URL, and `src/container.ts` passes it on. The issuer, audience, and age checks stay as they are. `pnpm token` and `test/tokens.ts` sign with the secret, so they need a key pair of their own after this change.

## Contributing

Contributions are welcome, including first ones. [CONTRIBUTING.md](CONTRIBUTING.md) walks through the setup and what a pull request needs. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

Found a security problem? Please report it privately, as [SECURITY.md](SECURITY.md) describes.

## License

MIT. See [LICENSE](LICENSE).
