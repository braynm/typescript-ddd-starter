# 4. The two modules

The starter ships with two example modules. They are there to be read, copied, and then deleted. This page says what each one shows, and how one module uses another.

## `order`: a rich module

An order starts as a draft, gets lines, is placed, and can be cancelled.

```
            add a line
             ┌─────┐
             ▼     │
open ──►  draft ───┴──► placed
             │             │
             └──► cancelled ◄┘
```

The rules, all in `src/modules/order/domain/order.ts`:

- A draft cannot have the same SKU on two lines.
- An order without lines cannot be placed.
- Only a draft can change.
- Cancelling keeps the time the order was placed, if it was.

What to look at:

| To see | Open |
|---|---|
| States as separate types | `domain/order.ts`: `DraftOrder`, `PlacedOrder`, `CancelledOrder` |
| A rule as a pure function | `domain/order.ts`: `addLine`, `place` |
| A use case | `application/place-order.ts` |
| An aggregate saved in one transaction | `infra/order-repo.drizzle.ts`: `update` |
| Two requests changing the same order safely | The `version` check in the same function |
| A database error turned into a domain error | `infra/order-repo.drizzle.ts`: `insertError` |
| A database row checked before it becomes an `Order` | `infra/order-mapper.ts` |

### Why an order has a version

Imagine two requests that add a line to the same order at the same moment. Both load the order with no lines. Each adds its own line and saves. Without a guard, the second save overwrites the first, and one line is silently lost.

So each order carries a `version` number. A save says "store this, but only if the version is still the one I loaded", and stores the next number. The second request finds that the version changed, writes nothing, and gets `OrderConflict`. The caller can load the order again and retry. This is called *optimistic concurrency*.

## `catalog`: a thin module

A product has a SKU, a name, and a price. That is all.

`src/modules/catalog/domain/product.ts` is one type and two functions. There are no states and no version, because there are no rules that need them. A product's value objects already check everything that can be wrong with it.

This is here to make a point: **not every module needs what `order` has.** When a module mostly stores and lists things, keep it this small. Add states and rules when the business has them, not before.

The layers are still worth keeping in a thin module. Its routes and its database code stay apart, its use cases stay testable without a database, and it can grow rules later without a rewrite.

## How modules talk to each other

`order` needs the price of a SKU. `catalog` knows it. The simple way would be for `order` to import `catalog`'s repository. That works on day one and hurts later: every change inside `catalog` can break `order`, and soon no module can be understood alone.

So a module never imports another module. This is how they are connected instead:

**1. The module that needs something describes it, in its own words.** `src/modules/order/application/ports.ts`:

```ts
export interface ProductPrices {
  priceOf: (organizationId: OrganizationId, sku: Sku) => Promise<Result<Money, UnknownSku | CorruptRecord | DbError>>
}
```

This is all `order` knows about products: a SKU has a price, or it is unknown. `UnknownSku` is an error of the `order` module.

**2. The module that has it offers a use case.** `src/modules/catalog/application/price-of-sku.ts` returns the price, or its own error, `SkuNotInCatalog`.

**3. One file connects the two.** `src/use-cases.ts`:

```ts
export const pricesFromCatalog = (catalog: Pick<CatalogUseCases, 'priceOfSku'>): ProductPrices => ({
  priceOf: (organizationId, sku) =>
    catalog
      .priceOfSku(organizationId, sku)
      .then(
        Result.mapError((error) =>
          error._tag === 'SkuNotInCatalog'
            ? new UnknownSku({ sku: error.sku, message: `No product with SKU ${error.sku} in the catalog` })
            : error
        )
      )
})
```

Read it in two steps. `catalog.priceOfSku(...)` returns a promise of a `Result`: the price, or an error. `Result.mapError(fn)`, given to `.then(...)`, changes the error inside that `Result` and leaves a price alone. Here it turns the catalog's `SkuNotInCatalog` into the order's `UnknownSku`, and passes any other error on unchanged.

`Pick<CatalogUseCases, 'priceOfSku'>` says the function needs only that one use case of the catalog, not all of them.

This is the only place where one module's use cases meet another's. `src/app.ts` and `src/container.ts` import both modules too, but only to mount each one's routes and build each one's repository.

**4. A lint rule blocks the shortcut.** A file in `modules/order` that imports from `modules/catalog` fails `pnpm lint`. So does one that imports the catalog's tables.

What this buys:

- `order` can be read and tested without `catalog`. Its tests use a small fake price list, `makeFakeProductPrices` in `test/fakes.ts`.
- Changing how `catalog` works inside cannot break `order`. Only the small adapter in `src/use-cases.ts` may need to change.
- If `catalog` later becomes a separate service, one adapter is rewritten. `order` does not change.

### Three more rules that keep modules apart

**Shared values live in `src/shared/values.ts`.** `Sku` and `Money` are there because both modules speak in them. Keep that file small. A type moves there only when a second module really needs it, because from then on every module depends on its rules.

**Each module reads only its own tables.** The tables are defined in `src/shared/db/schema/`, one file per module: `order.ts` and `catalog.ts`. A module's `infra/` folder imports its own file, such as `@/shared/db/schema/order`. `pnpm lint` fails on an import of another module's file, and on an import of `@/shared/db/schema` itself, which lists every table for the tool that creates them.

**No foreign keys between modules' tables.** An order line stores the SKU and the price at the moment the line was added. It does not point at a row in `products`. So changing a product's price never changes an existing order, and each module can change its own tables freely.

## What to read next

[5. Testing](testing.md) shows how each layer is tested.
