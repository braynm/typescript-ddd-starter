# Troubleshooting

Find the message you see, or the closest one.

## Setup

### `pnpm: command not found`

Run `corepack enable` once. Corepack comes with Node and provides the pnpm version this project pins. If `corepack` is missing too, install pnpm from [pnpm.io/installation](https://pnpm.io/installation).

### `Unsupported engine` or syntax errors at startup

Your Node is older than 22.9. Check with `node -v`. With [nvm](https://github.com/nvm-sh/nvm), run `nvm install` and `nvm use` in the project folder. It reads the version from `.nvmrc`.

## Starting the server

### `Invalid configuration:` followed by a list

The server reads its settings from the environment when it starts, and stops if one is missing or wrong. Each line names a setting. Common causes:

- No `.env` file. Run `cp .env.example .env`.
- `JWT_SECRET` is still the placeholder from `.env.example`, or shorter than 32 characters. Generate one with `openssl rand -base64 48`.
- `JWT_ISSUER` or `JWT_AUDIENCE` is missing. Copy both lines from `.env.example`.

`pnpm token` reads the same settings as the server, so it stops with the same message.

### `server.failed` with `EADDRINUSE`

Something else is using port 3000. Set another port in `.env`, such as `PORT=3001`, and use that port in your `curl` commands.

### `/health` answers 503

The server runs, but it cannot reach the database. Check, in order:

1. Is Postgres up? `docker compose ps` should list it as healthy. If not, `docker compose up -d`.
2. Does `DATABASE_URL` in `.env` match `compose.yaml`? The default is port 5440.

The server's log has a `health.check_failed` line with the reason.

## The database

### `docker compose up` fails with `port is already allocated`

Another program uses port 5440. Change `5440` in `'127.0.0.1:5440:5432'` in `compose.yaml`, for example to `'127.0.0.1:5441:5432'`, and change the port in `DATABASE_URL` in `.env` to match.

### `Please provide required params for Postgres driver`

`pnpm db:migrate` found no `DATABASE_URL`. It reads the `.env` file. Run `cp .env.example .env`.

### `relation "orders" does not exist`

The tables have not been created. Run `pnpm db:migrate`.

### I changed a table definition and nothing happened

A change in `src/shared/db/schema/` needs two steps: `pnpm db:generate` writes a new migration file, then `pnpm db:migrate` applies it.

### I want to start over with an empty database

`docker compose down -v` deletes the database and its data. Then `docker compose up -d` and `pnpm db:migrate`.

## Calling the API

### 401 `Unauthenticated` on every request

- The header must be `authorization: Bearer <token>`: the word `Bearer`, a space, then the token.
- A development token lasts one hour. Run `pnpm token` again.
- The token must be signed with the same `JWT_SECRET` the server uses, and name the same `JWT_ISSUER` and `JWT_AUDIENCE`. `pnpm token` takes all three from `.env`. If you changed one of them, restart the server and make a new token.
- A token issued more than a day ago is refused, even if it says it expires later. `JWT_MAX_AGE_SECONDS` sets that limit.

The server's log has an `auth.rejected` line with the reason. `ERR_JWT_EXPIRED` means the token expired or is too old. `ERR_JWT_CLAIM_VALIDATION_FAILED` means the issuer or the audience is not the one the server expects, or a claim is missing. `ERR_JWS_SIGNATURE_VERIFICATION_FAILED` means the secret differs.

### 400 `ValidationError`

The request did not match what the route accepts. `error.fields` in the response names each field and what is wrong with it. An extra field counts as wrong, because the schemas are strict.

If the message is `expected object, received undefined`, the body was not read at all. Add the header `content-type: application/json` to the request.

### 400 `BadRequest`

The body is not valid JSON. Check for a missing quote, comma, or closing brace.

### 413 `PayloadTooLarge`

The body is larger than the server accepts. Express's JSON reader stops at 100 kB unless you give it another limit in `src/app.ts`.

### 415 `UnsupportedMediaType`

The body is in a character set or a compression the server cannot read. Send JSON as UTF-8.

### 409 `OrderConflict`

Another request changed the order between your load and your save. Load the order again and retry. See "Why an order has a version" in [The two modules](modules.md).

### 500 `InternalError`

The response hides the reason on purpose. Find the `x-request-id` header of the response, and search the server's log for that id. The line `request.failed` or `request.defect` has the cause.

## Tests

### `Could not find a working container runtime strategy`

Docker is not running. Start Docker Desktop, wait until `docker info` works, and run the tests again. `pnpm test:unit` runs the tests that need no Docker.

### The database tests are slow the first time

The first run downloads the Postgres image. Later runs reuse it.

## Lint

### `domain/ imports no outer layer`, `Only infra/ talks to the database`, and similar

An import crosses a layer. The message says which rule. Move the code to the layer that is allowed to make that import, or pass the thing in as an argument. [Concepts](concepts.md) has the table of what each folder may import.

### `A module never imports another module`

One module imported another module's file. Declare a port in the importing module's `application/ports.ts` and connect the two in `src/use-cases.ts`. [The two modules](modules.md) shows how.

### `Import this module's own tables from @/shared/db/schema/...`

A module imported `@/shared/db/schema`, the list of every module's tables. Import the module's own file, which the message names.

### `A module never reads another module's tables`

Same fix as for importing another module: declare a port, and connect the two in `src/use-cases.ts`.

### `A module never imports the app's wiring`

A file in `src/modules/` imported `src/container.ts`, `src/use-cases.ts`, or another file that builds the app. Those files import the modules, not the other way round. Pass what the module needs as an argument.

### `Use a static import`

The code calls `import(...)` as a function. Write an `import` line at the top of the file, so the layer rules can see it.

### `Code style issues found` from `pnpm format:check` or `pnpm check`

Run `pnpm format`. It rewrites the files to the project's style.

## Still stuck?

Open an issue with the bug report form. Include the command you ran and the full message.
