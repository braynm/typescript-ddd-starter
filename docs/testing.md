# 5. Testing

## Run them

```sh
pnpm test:unit    # fast, needs only Node
pnpm test:db      # needs Docker running
pnpm test         # both
pnpm test:watch   # unit tests again on every save
```

The first `pnpm test:db` downloads a Postgres image, so it takes longer once.

## Two groups of tests

| Group | Files | Needs | What it covers |
|---|---|---|---|
| `unit` | `*.test.ts` | Nothing | Rules, use cases, routes, middleware, helpers |
| `db` | `*.db.test.ts` | Docker | The real repositories and database helpers, against a real Postgres |

A test file sits next to the file it tests. `order.ts` has `order.test.ts` beside it.

## What each layer's test looks like

### Domain: plain values in, plain values out

No setup at all. Build a value, call the function, check the result. See `src/modules/order/domain/order.test.ts`.

### Use cases: run on an in-memory fake

A use case needs a repository. A test gives it a fake one that keeps orders in memory, and a clock that always says the same time.

```ts
const clock = { now: () => MUCH_LATER }

it('places a draft that has lines, saves it as the next version, and returns what is now stored', async () => {
  const draft = aDraftWithLines()
  const orders = makeFakeOrderRepo([draft])

  const placed = expectOk(await placeOrder({ orders, clock })(GRACE_AT_ACME, ORDER_ID))

  expect(placed).toEqual({ ...draft, status: 'placed', placedAt: MUCH_LATER, updatedAt: MUCH_LATER, version: 1 })
  expect(expectOk(await orders.findById(ACME, ORDER_ID))).toEqual(placed)
})
```

This is from `src/modules/order/application/place-order.test.ts`. The helpers come from `test/`:

- `test/builders.ts` has the builders: ready-made values such as `aDraftWithLines()` and `GRACE_AT_ACME`, so a test states only what it is about.
- `test/fakes.ts` has the fakes: repositories that keep their data in memory.
- `expectOk` and `expectErr` are in `src/shared/result/testing.ts`. `expectOk(result)` returns the value, or fails the test if the result is an error. `expectErr(result, 'EmptyOrder')` does the opposite and returns the error.

### Repositories: one set of rules, run twice

A fake is only useful if it behaves like the real thing. Otherwise tests pass on the fake and the app fails on Postgres.

So the rules of a repository are written once, as a *contract*, in `test/contracts/order-repository.ts`. The same contract runs against both:

- the fake, in `test/fakes.test.ts`
- the real Drizzle repository, in `src/modules/order/infra/order-repo.drizzle.db.test.ts`

If the two ever disagree, one of those files fails. When you add a method to a repository, add its rules to the contract first.

A rule that only a database can break does not go in the contract. It goes in the `db` test file alone. `order-repo.drizzle.db.test.ts` has two such tests. They prove that a save is all or nothing: when writing the lines fails, the order row is not written either. A fake has no half-written state to test.

### Routes: the whole app, on fakes

`makeTestApp()` in `test/app.ts` builds the real Express app with the real middleware, the real use cases, and the real wiring between modules. The repositories are fakes. So are the clock, which always says the same time, and the ids, which come in a fixed order. A test sends real HTTP requests to it with Supertest. See `src/modules/order/http/routes.test.ts`.

These tests cover what a client sees: the status, the body, a 401 without a token, a 400 with the fields that were wrong.

### The lint rules: tested like code

The rules that keep the layers and the modules apart live in `eslint.config.js`. `test/lint-rules.test.ts` checks them one import at a time: this import in this file must fail, that one must pass. It uses made-up modules, so it keeps passing when you add or delete a module.

## How the database tests stay fast and separate

1. Testcontainers starts one Postgres for the whole run.
2. The migrations in `drizzle/` are applied once, to a template database.
3. Each test file gets its own copy of the template. Files run in parallel and never see each other's rows.
4. The container is removed when the run ends.

The code is in `test/db/`. Your development database from `docker compose` is never touched by a test.

## What a good test checks here

A test checks something a caller can observe: a return value, what is stored afterwards, an HTTP response, a log line. It does not check which internal function was called. That way a test fails when behavior breaks, and keeps passing when you only tidy the code.

## What to read next

[6. Add a module](add-a-module.md) walks you through building your own, tests included.
