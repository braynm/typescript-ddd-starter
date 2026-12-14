# 3. Patterns

Six things in this code may look unusual the first time. Each section below shows the problem first, then the pattern that solves it, with the smallest example that works.

- [Result: a failure is a value](#result-a-failure-is-a-value)
- [yield\*: stop at the first failure](#yield-stop-at-the-first-failure)
- [Tagged errors: a name the compiler can check](#tagged-errors-a-name-the-compiler-can-check)
- [Branded types: a value that proves it was checked](#branded-types-a-value-that-proves-it-was-checked)
- [States as types](#states-as-types)
- [Dependencies as arguments](#dependencies-as-arguments)

## Result: a failure is a value

**The problem.** With `throw`, a function's type does not say how it can fail.

```ts
const findOrder = (id: string): Order => { /* may throw... what? */ }
```

You have to read the function, and everything it calls, to know what to catch. If someone adds a new `throw` later, nothing tells the callers.

**The pattern.** The function returns a `Result`: either a value or an error. Both are in the type.

```ts
import { Result } from 'better-result'

const half = (n: number): Result<number, 'OddNumber'> =>
  n % 2 === 0 ? Result.ok(n / 2) : Result.err('OddNumber')

const result = half(10)
if (result.isOk()) {
  console.log(result.value) // 5
} else {
  console.log(result.error) // 'OddNumber'
}
```

`Result<number, 'OddNumber'>` reads as "a number, or the error OddNumber". The caller cannot reach `.value` without checking first, so a failure cannot be ignored by accident.

**In this starter.** Every function that can fail in a way the caller can act on returns a `Result`. Look at `OrderRepository` in `src/modules/order/application/ports.ts`: each method's type lists its errors.

`throw` is still used, for one thing only: a bug. A bug is a failure no caller could handle, such as a route mounted without authentication. Those end up as a 500 and a log line.

## yield\*: stop at the first failure

**The problem.** A use case is several steps, and each can fail. Checking each `Result` by hand buries the steps.

```ts
const found = await orders.findById(organizationId, id)
if (found.isErr()) return found
const draft = requireDraft(found.value)
if (draft.isErr()) return draft
const placed = place(draft.value, now)
if (placed.isErr()) return placed
// ...
```

**The pattern.** `Result.gen` runs a function where `yield*` means: "give me the value if this succeeded. If it failed, stop here and return that failure."

```ts
Result.gen(async function* () {
  const order = yield* Result.await(orders.findById(organizationId, id))
  const draft = yield* requireDraft(order)
  const placed = yield* place(draft, now)
  yield* Result.await(orders.update(placed))
  return Result.ok(placed)
})
```

The `*` in `async function* ()` makes this a generator function. A generator is a function that can pause at each `yield` and hand a value to whoever is running it. Here `Result.gen` is running it. At each pause it looks at the `Result` it was handed, and either continues with the value or stops with the error. That is all you need to know about generators to use the pattern.

Read it top to bottom as the happy path. Three things to know:

- `yield*` on a `Result` unwraps it. `order` is an `Order`, not a `Result`.
- For a function that returns a promise, wrap the call in `Result.await(...)`. `findById` talks to the database, so it needs it. `requireDraft` is a plain function, so it does not.
- The errors add up by themselves. The return type of the whole block is the final value, or any error any step can produce. You never write that list by hand.

If you know `async`/`await`: `await` unwraps a promise and stops on a rejection. `yield*` here unwraps a `Result` and stops on an error. Same idea, different wrapper.

**In this starter.** Every use case with more than one step is written this way. `src/modules/order/application/place-order.ts` is the shortest full example. A use case with one step, such as `list-orders.ts`, returns the repository's `Result` as it is.

## Tagged errors: a name the compiler can check

**The problem.** A caller needs to tell errors apart. Comparing message strings breaks when someone rewords a message.

**The pattern.** Each error is a small class with a fixed name, called its tag, plus whatever details are useful.

```ts
import { TaggedError } from 'better-result'

export class EmptyOrder extends TaggedError('EmptyOrder')<{
  orderId: OrderId
  message: string
}> {}
```

Read the first line in three pieces. `TaggedError('EmptyOrder')` makes an error class whose tag is `EmptyOrder`. The `<{ ... }>` after it lists the fields this error carries. The `{}` at the end is the class body, which is empty.

Every tagged error has a `_tag` field holding its name. TypeScript knows the exact set of tags a function can return, which makes this possible in `src/modules/order/http/routes.ts`:

```ts
const STATUS = {
  ...SHARED_STATUS,
  OrderNotFound: 404,
  EmptyOrder: 409
  // ...
} as const
```

`SHARED_STATUS` holds the statuses of the errors that shared code returns, such as `DbError`. `as const` makes the table read-only.

If a use case can return a tag this table does not list, the file does not compile. Add a new error to a use case and the compiler walks you to every place that must decide what to do with it.

**Naming.** An error is named for what happened in the domain's words (`EmptyOrder`, `SkuTaken`), not for the HTTP status it becomes. The status is chosen in `http/`, the only layer that knows about HTTP.

## Branded types: a value that proves it was checked

**The problem.** A SKU and an order reference are both strings. Nothing stops you from passing one where the other belongs, or from passing a string nobody validated.

```ts
const priceOf = (sku: string) => { /* is this a real SKU? was it checked? */ }
priceOf(order.reference) // compiles. wrong.
```

**The pattern.** A *brand* makes a type that is a string underneath, but that TypeScript treats as its own type. The only way to get one is to parse it.

```ts
import { z } from 'zod'

export const Sku = z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,63}$/).brand<'Sku'>()
export type Sku = z.infer<typeof Sku>

const priceOf = (sku: Sku) => { /* sku is valid. No check needed. */ }

priceOf('WIDGET-1')            // does not compile: a plain string is not a Sku
priceOf(Sku.parse('WIDGET-1')) // compiles, and was checked
priceOf(Sku.parse('widget 1')) // compiles, and throws at the parse: lowercase and a space
```

The same name is used twice on purpose. `Sku` the value is the Zod schema that does the checking. `Sku` the type is what a checked value has. `z.infer<typeof Sku>` asks Zod for that type, so it is never written by hand. TypeScript keeps values and types apart, so the two do not clash.

A brand costs nothing when the program runs. A `Sku` is an ordinary string in memory.

**In this starter.** Value objects live in each module's `domain/values.ts`. The ones that two modules use live in `src/shared/values.ts`, and the user and organization ids in `src/shared/ids.ts`. Requests are parsed into them in `http/schema.ts`, and database rows in `infra/*-mapper.ts`. In between, nothing checks them again.

## States as types

**The problem.** An order can be a draft, placed, or cancelled. With one type and a `status` field, every function must remember to check the status.

```ts
const place = (order: Order) => {
  if (order.status !== 'draft') throw new Error('...') // easy to forget
}
```

**The pattern.** Each state is its own type. A function asks for the state it needs.

```ts
export type DraftOrder = OrderFields & Readonly<{ status: 'draft' }>
export type PlacedOrder = OrderFields & Readonly<{ status: 'placed'; placedAt: Date }>
export type CancelledOrder = OrderFields & Readonly<{ status: 'cancelled'; placedAt: Date | null; cancelledAt: Date }>
export type Order = DraftOrder | PlacedOrder | CancelledOrder

export const place = (order: DraftOrder, now: Date): Result<PlacedOrder, EmptyOrder> => { /* ... */ }
```

Passing a `PlacedOrder` to `place` does not compile. The mistake is caught while you type, not in production.

Each state also carries only the fields that make sense for it. A `PlacedOrder` always has `placedAt`. A `DraftOrder` has no such field, so nobody can read a placed time that does not exist.

One runtime check remains. An order loaded from the database could be in any state, so `requireDraft` checks once and hands back a `DraftOrder` or an `OrderNotDraft` error. After that line, the compiler knows.

**In this starter.** `src/modules/order/domain/order.ts`.

## Dependencies as arguments

**The problem.** A use case needs a repository and a clock. If it imports the real ones directly, every test needs a real database and cannot control the time.

**The pattern.** The use case takes what it needs as an argument. It is a function that returns a function.

```ts
export const placeOrder =
  (deps: Readonly<{ orders: OrderRepository; clock: Clock }>) =>   // called once, with the dependencies
  (principal: Principal, id: OrderId) =>                           // called per request, with the input
    Result.gen(async function* () { /* ... */ })
```

It is called in two steps, at two different times.

```ts
// Step 1: when the app starts, in src/use-cases.ts. Runs once.
const placeOrderForReal = placeOrder({ orders: drizzleOrderRepo, clock: systemClock })

// Step 2: on each request, in http/routes.ts. Runs every time.
await placeOrderForReal(principal, orderId)
```

After step 1 you hold a function that already knows its repository and clock. Routes call it without knowing either exists.

A test does the same two steps with different arguments:

```ts
const orders = makeFakeOrderRepo([aDraftWithLines()])      // an in-memory repository
const clock = { now: () => new Date('2026-03-05T09:00:00Z') } // a clock that always says the same time

const placed = await placeOrder({ orders, clock })(GRACE_AT_ACME, ORDER_ID)
```

No database, no server, and the time is whatever the test says. This is all "dependency injection" means here: passing things in instead of importing them.

Each use case names only what it uses. `placeOrder` asks for `orders` and `clock`. It cannot reach the product repository, because nobody handed it one.

**In this starter.** Every file in `src/modules/*/application/`. The wiring is in `src/use-cases.ts`.

## What to read next

[4. The two modules](modules.md) shows what `order` and `catalog` each demonstrate.
