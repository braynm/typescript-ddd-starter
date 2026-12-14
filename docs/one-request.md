# 2. One request, step by step

This page follows one request through every file it touches. Open each file as you read. The request adds a line to an order:

```sh
curl localhost:3000/api/orders/$ORDER/lines \
  -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"sku":"WIDGET-1","quantity":2}'
```

Here is the path it takes. The numbers match the sections below.

```
request
  1. middleware        give it an id and a logger
  2. authenticated     who is calling?
  3. http/schema       is the input well-formed?
  4. http/routes       call the use case
  5. application       load, check, ask the price, apply the rule, save
  6. domain            the rule itself
  7. infra             write to Postgres
  8. route             turn the result into a response
response
```

## 1. The request gets an id

File: `src/shared/http/middleware.ts`, function `requestScope`.

Every request gets an id and a logger that adds that id to each line it writes. When something fails, you search the logs for one id and see everything that happened in that request.

## 2. Who is calling?

File: `src/shared/http/authenticated.ts`, which calls `src/shared/access/load-principal.ts`.

The token in the `Authorization` header is verified: its signature, who issued it, who it is for, that it has not expired, and that it is less than a day old. `src/shared/access/verify-token.ts` does those checks. If the token passes, the request gets a `Principal`: the user's id and the organization they act for. If not, the response is 401 and nothing else runs.

## 3. Is the input well-formed?

File: `src/modules/order/http/schema.ts`.

```ts
export const OrderParams = z.strictObject({ id: OrderId })

// No price: it comes from the catalog, not from the caller
export const AddOrderLineBody = z.strictObject({ sku: Sku, quantity: Quantity })
```

These are two [Zod](https://zod.dev) schemas. A schema describes what a value must look like. The first is for the path, which carries the order's `id`. The second is for the body. `OrderId`, `Sku` and `Quantity` are the domain's own value objects, so after parsing, the input is already made of domain types.

A quantity of 0 stops here with a 400 that names the field, `quantity`. So does a body with a field the schema does not list.

This is called *parsing at the boundary*: data from outside is checked once, where it enters. Code further in trusts its types.

## 4. The route calls the use case

File: `src/modules/order/http/routes.ts`.

```ts
.post(
  '/:id/lines',
  route(STATUS, {
    parse: (req) => paramsAndBody(req, OrderParams, AddOrderLineBody),
    run: (principal, { params, body }) => useCases.addOrderLine(principal, params.id, body),
    toData: toOrderResponse
  })
)
```

A route has three small parts:

- `parse` reads the input. `paramsAndBody` checks the path with the first schema from step 3 and the body with the second, and reports every wrong field at once.
- `run` calls the use case.
- `toData` shapes the result for the response.

`route` and `paramsAndBody` are helpers in `src/shared/http/route.ts`. `route` runs the three parts in order. `STATUS` is a table that gives each error its HTTP status. Step 8 shows it. A route contains no rules and no SQL.

## 5. The use case

File: `src/modules/order/application/add-order-line.ts`.

The code below uses `Result`, `yield*`, and a function that returns a function. If they are new to you, read the code as the list under it says, then see [Patterns](patterns.md), which explains each one.

```ts
export const addOrderLine =
  (deps: Readonly<{ orders: OrderRepository; prices: ProductPrices; clock: Clock }>) =>
  (principal: Principal, id: OrderId, input: Readonly<{ sku: Sku; quantity: Quantity }>) =>
    Result.gen(async function* () {
      const order = yield* Result.await(deps.orders.findById(principal.organizationId, id))
      const draft = yield* requireDraft(order)
      const unitPrice = yield* Result.await(deps.prices.priceOf(principal.organizationId, input.sku))
      const changed = yield* addLine(draft, { sku: input.sku, quantity: input.quantity, unitPrice }, deps.clock.now())
      yield* Result.await(deps.orders.update(changed))
      return Result.ok(saved(changed))
    })
```

Read the five lines in the middle as a script:

1. Load the order. Only the caller's organization is searched.
2. Check that it is still a draft.
3. Ask for the price of the SKU.
4. Apply the rule that adds a line.
5. Save.

The last line returns the order. `saved(changed)` is the order as the database now holds it: the same order, one version later. Step 7 explains the version.

Any of these can fail. If one does, the function stops there and returns that failure. That is what `yield*` does here, and [Patterns](patterns.md#yield-stop-at-the-first-failure) explains it.

Notice what the use case does not do. It does not know that orders live in Postgres. It asks `deps.orders`, which is a *port*: an interface that says "something that can find and update orders". It does not know where prices come from either. It asks `deps.prices`.

## 6. The rule

File: `src/modules/order/domain/order.ts`.

```ts
export const addLine = (order: DraftOrder, line: OrderLine, now: Date): Result<DraftOrder, SkuAlreadyOnOrder> => {
  if (order.lines.some((existing) => existing.sku === line.sku)) {
    return Result.err(
      new SkuAlreadyOnOrder({
        orderId: order.id,
        sku: line.sku,
        message: `Order ${order.id} already has a line for ${line.sku}`
      })
    )
  }
  return Result.ok({ ...order, lines: [...order.lines, line], updatedAt: now })
}
```

This is the business rule: an order cannot have the same SKU on two lines. Three things to notice:

- **It takes a `DraftOrder`, not any order.** Adding a line to a placed order is not an error this function has to handle. It does not compile.
- **Its return type lists how it can fail.** `Result<DraftOrder, SkuAlreadyOnOrder>` reads as "a draft order, or the error SkuAlreadyOnOrder".
- **It changes nothing.** It returns a new order and leaves the old one as it was. The current time is passed in as `now`, so a test can choose it.

## 7. Saving

File: `src/modules/order/infra/order-repo.drizzle.ts`, function `update`.

This is the *adapter* for the `OrderRepository` port: the code that really talks to Postgres. It writes the order row and its lines in one transaction, so they are saved together or not at all.

It also guards against two requests changing the same order at once. Each order carries a `version` number. The save only succeeds if the row still has the version this request loaded, and it stores the next number. If another request saved first, nothing is written and the caller gets `OrderConflict`.

## 8. The response

File: `src/shared/http/route.ts`.

The use case returned either a value or an error. `route` turns that into a response:

- A value becomes `{ "data": ... }` with status 200.
- An error gets its status from the table at the top of `routes.ts`:

```ts
const STATUS = {
  ...SHARED_STATUS,
  OrderNotFound: 404,
  OrderNotDraft: 409,
  SkuAlreadyOnOrder: 409,
  // ...
} as const
```

If a use case can return an error that this table does not list, `routes.ts` does not compile. You cannot forget to choose a status for a new error.

An error with a 5xx status never shows its message to the caller. The caller sees "Internal error", and the real message goes to the log with the request id from step 1.

## What just happened

| Step | Folder | Could you test it without a database or a server? |
|---|---|---|
| 3. Schema | `http/` | Yes |
| 5. Use case | `application/` | Yes, with an in-memory fake for the ports |
| 6. Rule | `domain/` | Yes, with plain values |
| 7. Saving | `infra/` | No. It is tested against a real Postgres. |

Most of the logic sits in steps 5 and 6, and both run in milliseconds in a test. That is the payoff of the layers.

## What to read next

[3. Patterns](patterns.md) explains `Result`, `yield*`, and the other parts that may look unusual.
