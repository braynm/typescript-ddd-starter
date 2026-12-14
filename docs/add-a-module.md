# 6. Add a module

This is a guided exercise. You build a small module called `customer` by following `catalog`, the thin example, one file at a time. Typing it out yourself is the fastest way to learn where things go.

It takes an afternoon. Each step ends with a command that should pass. If it does not, fix that before moving on. [Troubleshooting](troubleshooting.md) covers the common messages. Step 5 is a good place to stop and come back later.

**Before you start:**

- Finish the [quick start](../README.md#quick-start). Step 1 needs your `.env` file and the Postgres that `docker compose up -d` starts.
- Read [Testing](testing.md). This page uses its words: fake, builder, contract.
- Run `pnpm check` and make sure it passes.

## The module, in words

Write down the rules before any code. For this exercise:

- A customer has a name and an email.
- An email is unique within an organization.
- A customer can be renamed.
- Customers are listed by email.

That is a thin module: no states, no rules beyond what the value objects check. So `catalog` is the right model to follow, not `order`.

You work from the inside out: tables, then the domain, then use cases, then the database code, then the routes, then the wiring. Each step only depends on the ones before it.

The models are named by their path inside `src/modules/`. So `catalog/application/list-products.ts` is `src/modules/catalog/application/list-products.ts`.

## Step 1. The table

Every module's tables are defined in `src/shared/db/schema/`, one file per module, named after the module. They sit together because the migration tool reads all tables from one folder. Each module still owns its file: only that module's `infra/` folder imports it.

Create `src/shared/db/schema/customer.ts`:

```ts
import { pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'

export const customers = pgTable(
  'customers',
  {
    id: uuid().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    name: text().notNull(),
    email: text().notNull(),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull()
  },
  (table) => [unique('customers_organization_email_unique').on(table.organizationId, table.email)]
)
```

The `unique(...)` line is the database's guarantee that no organization has the same email twice. Remember its name. Step 6 uses it.

Add one line to `src/shared/db/schema/index.ts`:

```ts
export * from './customer'
```

That file lists every module's tables for the migration tool. No module imports it.

A migration is a SQL file that changes the database to match the table files. Create one and apply it:

```sh
pnpm db:generate --name add_customers   # writes a new folder in drizzle/ with the SQL
pnpm db:migrate                         # runs it on your development database
```

Open the new `migration.sql` and read it. It should contain one `CREATE TABLE "customers"`.

**Check:** `pnpm typecheck` passes.

## Step 2. The domain

Create the folder `src/modules/customer/domain/`.

First the value objects, in `values.ts`. A value object is a value with a rule. [Patterns](patterns.md#branded-types-a-value-that-proves-it-was-checked) explains the `.brand` and `z.infer` parts.

```ts
import { z } from 'zod'
import { NOT_PLAIN_TEXT, isPlainText } from '@/shared/values'

export const CustomerId = z.uuid().brand<'CustomerId'>()
export type CustomerId = z.infer<typeof CustomerId>

export const CustomerName = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .refine(isPlainText, NOT_PLAIN_TEXT)
  .brand<'CustomerName'>()
export type CustomerName = z.infer<typeof CustomerName>

// Lowercased, so Ada@example.com and ada@example.com are the same customer
export const Email = z.email().max(254).toLowerCase().brand<'Email'>()
export type Email = z.infer<typeof Email>
```

The `.refine(isPlainText, NOT_PLAIN_TEXT)` line refuses control characters. Postgres cannot store one of them, the NUL byte, so without this line such a name would fail at the database and not at the request.

Then the customer itself, in `customer.ts`:

```ts
import { TaggedError } from 'better-result'
import type { CustomerId, CustomerName, Email } from './values'
import type { OrganizationId, UserId } from '@/shared/ids'

export class CustomerNotFound extends TaggedError('CustomerNotFound')<{
  customerId: CustomerId
  message: string
}> {}

export class EmailTaken extends TaggedError('EmailTaken')<{
  email: Email
  message: string
}> {}

export type Customer = Readonly<{
  id: CustomerId
  organizationId: OrganizationId
  name: CustomerName
  email: Email
  createdBy: UserId
  createdAt: Date
  updatedAt: Date
}>

export const createCustomer = (input: {
  id: CustomerId
  organizationId: OrganizationId
  name: CustomerName
  email: Email
  by: UserId
  now: Date
}): Customer => ({
  id: input.id,
  organizationId: input.organizationId,
  name: input.name,
  email: input.email,
  createdBy: input.by,
  createdAt: input.now,
  updatedAt: input.now
})

export const rename = (customer: Customer, name: CustomerName, now: Date): Customer => ({
  ...customer,
  name,
  updatedAt: now
})
```

Two bits of syntax, if they are new to you:

- `class CustomerNotFound extends TaggedError('CustomerNotFound')<{ ... }> {}` declares an error. [Patterns](patterns.md#tagged-errors-a-name-the-compiler-can-check) reads that line piece by piece.
- `Readonly<{ ... }>` makes every field read-only. A customer is never changed in place. `rename` returns a new one.

Notice what is not here: no database, no HTTP, no clock. The time is passed in as `now`. That is what makes this file easy to test.

Now a test, in `customer.test.ts` next to it:

```ts
import { describe, expect, it } from 'vitest'
import { createCustomer, rename } from './customer'
import { CustomerId, CustomerName, Email } from './values'
import { ACME, ADA, LATER, NOW, testUuid } from '../../../../test/builders'

describe('rename', () => {
  it('changes the name and the time of the change, and nothing else', () => {
    const customer = createCustomer({
      id: CustomerId.parse(testUuid(1)),
      organizationId: ACME,
      name: CustomerName.parse('Ada'),
      email: Email.parse('ada@example.com'),
      by: ADA,
      now: NOW
    })

    const renamed = rename(customer, CustomerName.parse('Ada Lovelace'), LATER)

    expect(renamed).toEqual({ ...customer, name: 'Ada Lovelace', updatedAt: LATER })
  })
})
```

Add a `values.test.ts` too, modelled on `src/modules/catalog/domain/values.test.ts`. Test what each value object accepts and refuses: an empty name, an email without an `@`, an email in capitals.

**Check:** `pnpm test:unit` passes, and `pnpm lint` passes.

## Step 3. The port

A use case will need to load and save customers. Describe that need as an interface, without saying how it is done. Create `src/modules/customer/application/ports.ts`:

```ts
import type { Result } from 'better-result'
import type { Customer, CustomerNotFound, EmailTaken } from '../domain/customer'
import type { CustomerId } from '../domain/values'
import type { CorruptRecord } from '@/shared/db/corrupt-record'
import type { DbError } from '@/shared/db/query'
import type { OrganizationId } from '@/shared/ids'

export interface CustomerRepository {
  // Sorted by email
  listByOrganization: (organizationId: OrganizationId) => Promise<Result<readonly Customer[], CorruptRecord | DbError>>
  // A customer of another organization is CustomerNotFound, the same as one that doesn't exist
  findById: (
    organizationId: OrganizationId,
    id: CustomerId
  ) => Promise<Result<Customer, CustomerNotFound | CorruptRecord | DbError>>
  // An email is unique within an organization
  insert: (customer: Customer) => Promise<Result<void, EmailTaken | DbError>>
  // A customer that is not stored in its organization is CustomerNotFound: update never creates one
  update: (customer: Customer) => Promise<Result<void, CustomerNotFound | DbError>>
}
```

Every method takes the organization id, or a customer that carries it. That is how one organization never sees another's customers.

Two errors come from shared code. `DbError` means the database failed. `CorruptRecord` means a row was read that does not fit the domain's types.

**Check:** `pnpm typecheck` passes.

## Step 4. The fake and its contract

Before the real database code, write the in-memory version and the rules both versions must follow. You will run your use case tests on the fake.

1. **Builders.** In `test/builders.ts`, add ready-made values for tests: a `CUSTOMER_ID` and `aCustomer()`. Model them on `PRODUCT_ID` and `aProduct` in the same file. Make ids with `testUuid(n)`. A made-up id such as `11111111-1111-1111-1111-111111111111` is refused, because `z.uuid()` checks more than the shape.
2. **The fake.** In `test/fakes.ts`, add `makeFakeCustomerRepo`. Model it on `makeFakeProductRepo` in the same file. It keeps customers in a `Map` and follows the four comments in the port.
3. **The contract.** Create `test/contracts/customer-repository.ts`, modelled on `test/contracts/product-repository.ts`. It exports `customerRepositoryContract`. Write a test for each rule in the port's comments:
   - The list is sorted by email, and holds none of another organization's customers.
   - Another organization's customer is `CustomerNotFound`.
   - The same email twice in one organization is `EmailTaken`. The same email in two organizations is fine.
   - Updating a customer that is not stored is `CustomerNotFound`, and stores nothing.
4. **Run the contract on the fake.** Add to `test/fakes.test.ts`:

```ts
import { customerRepositoryContract } from './contracts/customer-repository'
import { makeFakeCustomerRepo } from './fakes'

describe('makeFakeCustomerRepo', () => {
  customerRepositoryContract((seed) => Promise.resolve(makeFakeCustomerRepo(seed)))
})
```

The file already imports from `./fakes`. Add `makeFakeCustomerRepo` to that import.

**Check:** `pnpm test:unit` passes.

## Step 5. The use cases

One file per thing a user can do, in `src/modules/customer/application/`. Here is `add-customer.ts` in full:

```ts
import { Result } from 'better-result'
import { createCustomer } from '../domain/customer'
import { CustomerId, type CustomerName, type Email } from '../domain/values'
import type { CustomerRepository } from './ports'
import type { Principal } from '@/shared/access/principal'
import type { Clock, Ids } from '@/shared/ports'

export const addCustomer =
  (deps: Readonly<{ customers: CustomerRepository; clock: Clock; ids: Ids }>) =>
  (principal: Principal, input: Readonly<{ name: CustomerName; email: Email }>) =>
    Result.gen(async function* () {
      const customer = createCustomer({
        id: CustomerId.parse(deps.ids.next()),
        organizationId: principal.organizationId,
        name: input.name,
        email: input.email,
        by: principal.userId,
        now: deps.clock.now()
      })

      yield* Result.await(deps.customers.insert(customer))
      return Result.ok(customer)
    })
```

If the shape `(deps) => (principal, input) =>` or the `yield*` is new to you, [Patterns](patterns.md) explains both.

`Clock` and `Ids` are two small ports in `src/shared/ports.ts`. One gives the current time and the other a new id. A use case asks for them, so a test can choose both.

Write the other three files yourself:

| File | Exports | What it does | Model |
|---|---|---|---|
| `list-customers.ts` | `listCustomers` | Returns the organization's customers | `catalog/application/list-products.ts` |
| `rename-customer.ts` | `renameCustomer` | Finds the customer, calls `rename`, saves | `catalog/application/change-product-price.ts` |
| `use-cases.ts` | `makeCustomerUseCases` | Builds all three together | `catalog/application/use-cases.ts` |

Use these names. Later steps import them.

Write a test for each use case, on the fake from step 4. `catalog/application/add-product.test.ts` is the model.

**Check:** `pnpm test:unit` passes.

This is the halfway point. If you stop here, run `pnpm format` and then `pnpm check`. Both pass: nothing uses the module yet, and nothing is broken.

## Step 6. The database code

Create `src/modules/customer/infra/`. The models use a few helpers. This is what each one does:

| Helper | From | What it does |
|---|---|---|
| `query(name, call)` | `@/shared/db/query` | Runs one database call. A failure comes back as an error value, never as a throw. |
| `isUniqueViolation(error, constraint)` | `@/shared/db/query` | Says whether the failure is a duplicate on that constraint |
| `asDbError(error)` | `@/shared/db/query` | Turns any other failure into a plain `DbError` |
| `Result.map(fn)`, `Result.mapError(fn)` | `better-result` | Change the value, or the error, inside a `Result`. Given to `.then(...)`, they change the `Result` that a promise holds. |
| `Result.all(results)` | `better-result` | Turns a list of results into one result that holds a list, or the first error |
| `Conn` | `@/shared/db/transaction` | The database connection, or a transaction on it |

1. **The mapper**, `customer-mapper.ts`, exports `toCustomer` and `toRow`. It turns a database row into a `Customer` and back. Model: `catalog/infra/product-mapper.ts`. It parses each row with Zod, so a row that breaks the domain's rules becomes a `CorruptRecord` error and never an invalid `Customer`. The model ends with a `.transform` that renames one column. A customer has no renamed column, so leave that part out.
2. **The repository**, `customer-repo.drizzle.ts`, exports `makeCustomerRepo`. It fulfils the port from step 3 with real queries. Model: `catalog/infra/product-repo.drizzle.ts`.
3. **The test**, `customer-repo.drizzle.db.test.ts`, runs the contract from step 4 against Postgres. Model: `catalog/infra/product-repo.drizzle.db.test.ts`. It is about thirty lines, because the rules are already written.

Three things to get right in these files:

**Import your own table file.** All three files get the `customers` table from your module's own file, `@/shared/db/schema/customer`. The repository's import is:

```ts
import { customers } from '@/shared/db/schema/customer'
```

`pnpm lint` refuses `@/shared/db/schema`, the list of every module's tables, and it refuses another module's file.

**Sort the list the same way everywhere.** In `listByOrganization`, sort by email like this:

```ts
orderBy: (customer, { sql }) => sql`${customer.email} collate "C"`
```

`collate "C"` compares character codes, which is also how the fake compares two strings. Without it the order depends on how Postgres was built, and an email with a dot or a plus sorts differently from one server to the next.

**Name the constraint.** Use the constraint name from step 1 to turn a duplicate email into `EmailTaken`:

```ts
const EMAIL_UNIQUE = 'customers_organization_email_unique'
```

**Check:** `pnpm test:db` passes. Docker must be running.

If the contract passes on the fake and fails on Postgres, one of the two is wrong. Decide which behavior you want, and fix the other.

## Step 7. The routes

Create `src/modules/customer/http/`.

| File | Exports | What it holds | Model |
|---|---|---|---|
| `schema.ts` | `CustomerParams`, `AddCustomerBody`, `RenameCustomerBody` | What each route accepts, as Zod schemas built from your value objects | `catalog/http/schema.ts` |
| `customer-response.ts` | `toCustomerResponse` | The shape of a customer in a response | `catalog/http/product-response.ts` |
| `routes.ts` | `customerRoutes` | The routes and the status of each error | `catalog/http/routes.ts` |

Plan three routes:

| Route | Body | Answers |
|---|---|---|
| `GET /` | none | 200 with the list |
| `POST /` | `{ "name": ..., "email": ... }` | 201 with the new customer |
| `PUT /:id/name` | `{ "name": ... }` | 200 with the renamed customer |

The model builds each route from three helpers:

- `route(STATUS, { parse, run, toData })`, from `@/shared/http/route`, builds the handler. Add `okStatus: 201` to the route that creates something. Without it the answer is 200.
- `parseWith(Schema)(value)`, from `@/shared/result/parse`, checks one value, such as `req.body`, and returns a `Result`.
- `paramsAndBody(req, Params, Body)`, from `@/shared/http/route`, checks the path and the body together.

The rename route reads an id from the path and a name from the body, so it uses the third one:

```ts
.put(
  '/:id/name',
  route(STATUS, {
    parse: (req) => paramsAndBody(req, CustomerParams, RenameCustomerBody),
    run: (principal, { params, body }) => useCases.renameCustomer(principal, params.id, body.name),
    toData: toCustomerResponse
  })
)
```

In `routes.ts`, the status table decides what each error becomes:

```ts
const STATUS = {
  ...SHARED_STATUS,
  CustomerNotFound: 404,
  EmailTaken: 409
} as const
```

`SHARED_STATUS` holds the statuses of the shared errors, such as `DbError`. `as const` makes the table read-only.

Try leaving `EmailTaken` out. `pnpm typecheck` fails on the route that can return it. That is the compiler making sure every error gets a status.

**Check:** `pnpm typecheck` and `pnpm lint` pass.

## Step 8. Wire it in

The module exists, but nothing uses it yet. Four files connect it.

**`src/use-cases.ts`**: add the repository to what the use cases run on, and build the module's use cases.

```ts
import type { CustomerRepository } from '@/modules/customer/application/ports'
import { makeCustomerUseCases } from '@/modules/customer/application/use-cases'
```

```ts
export type UseCaseDeps = Readonly<{
  orders: OrderRepository
  products: ProductRepository
  customers: CustomerRepository
  clock: Clock
  ids: Ids
}>
```

```ts
// inside makeUseCases
const customers = makeCustomerUseCases({ customers: deps.customers, clock: deps.clock, ids: deps.ids })
return { catalog, customers, orders }
```

**`src/container.ts`**: hand over the real repository.

```ts
import { makeCustomerRepo } from '@/modules/customer/infra/customer-repo.drizzle'
```

```ts
const deps: UseCaseDeps = {
  orders: makeOrderRepo(db),
  products: makeProductRepo(db),
  customers: makeCustomerRepo(db),
  clock,
  ids
}
```

**`test/app.ts`**: hand over the fake. Add `makeFakeCustomerRepo` to the import from `./fakes`, and add this line to the `deps` object, next to `products:`.

```ts
customers: makeFakeCustomerRepo(),
```

**`src/app.ts`**: mount the routes, next to the other two.

```ts
import { customerRoutes } from '@/modules/customer/http/routes'
```

```ts
.use('/customers', customerRoutes(useCases.customers))
```

You do not have to remember these four. After the first edit, `pnpm typecheck` fails in `container.ts` and `test/app.ts` until both have a `customers` line.

Now write route tests in `src/modules/customer/http/routes.test.ts`, modelled on `catalog/http/routes.test.ts`. They send real HTTP requests to the whole app on fakes.

**Check:** run `pnpm format`, then `pnpm check`. The first rewrites your files to the project's style. The second runs everything, and it refuses a file that is not in that style.

## Step 9. Try it for real

With `pnpm dev` running:

```sh
TOKEN=$(pnpm -s token)
curl -si localhost:3000/api/customers \
  -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"name":"Ada Lovelace","email":"ada@example.com"}'
```

Send it twice. The first answer starts with `HTTP/1.1 201` and has the customer under `data`. The second starts with `HTTP/1.1 409` and has `"code":"EmailTaken"`.

## What you built

| You wrote | In | It knows about |
|---|---|---|
| The rules | `domain/` | Nothing but itself |
| What a user can do | `application/` | The rules, and a port |
| Queries | `infra/` | The rules, the port, the database |
| Routes | `http/` | The use cases, HTTP |
| A few lines in four wiring files | `src/` and `test/` | Everything, in one place |

## When the module needs another module

Do not import it. Declare a port for what you need and connect the two in `src/use-cases.ts`. [The two modules](modules.md#how-modules-talk-to-each-other) shows how `order` gets prices from `catalog`.

## Starting clean

When your own first module works, delete the examples. The `customer` module from this exercise counts as your own. The steps below name it where they need an example.

1. Delete `src/modules/order` and `src/modules/catalog`.
2. Delete `src/shared/db/schema/order.ts` and `src/shared/db/schema/catalog.ts`, and their two lines in `src/shared/db/schema/index.ts`. In `src/shared/db/relations.ts`, delete the `orders` and `orderLines` entries. If none are left, the last line becomes `export const relations = defineRelations(schema)`.
3. In `test/`, delete what belongs to the examples:
   - `contracts/order-repository.ts` and `contracts/product-repository.ts`.
   - In `fakes.ts`: `makeFakeOrderRepo`, `makeFakeProductRepo`, and `makeFakeProductPrices`. In `fakes.test.ts`: their three `describe` blocks.
   - In `builders.ts`: everything from `ORDER_ID` down to `aGadget`. Keep the shared values above them, such as `testUuid`, `NOW`, `ADA`, `GRACE`, `ACME`, `GLOBEX`, and `ADA_AT_ACME`. Other tests use them.
4. Remove the examples from the four wiring files of step 8:
   - `src/use-cases.ts`: `pricesFromCatalog`, the `orders` and `products` lines of `UseCaseDeps`, and the `catalog` and `orders` use cases in `makeUseCases`.
   - `src/container.ts` and `test/app.ts`: the `orders:` and `products:` lines.
   - `src/app.ts`: the `/products` and `/orders` lines.
5. Fix the two tests that used the examples:
   - Delete `src/use-cases.test.ts`. It tests `pricesFromCatalog`.
   - In `src/container.db.test.ts`, two tests open an order and price a line. Rewrite the first for a use case of your own module, such as `addCustomer` and then `listCustomers`. Delete the second.
6. Run `pnpm lint`. It lists every import that is now unused, in eight files. Remove them.
7. Delete the `drizzle/` folder and run `pnpm db:generate --name init` for a fresh first migration.
8. Reset your development database, because it still has the old tables: `docker compose down -v`, then `docker compose up -d`, then `pnpm db:migrate`.
9. Run `pnpm format`, then `pnpm check`.

Keep `src/shared/` and the root files. That is the plumbing you came for. The README still describes the examples, so rewrite its routes table for your own.

`eslint.config.js` reads the module names from `src/modules`, so it needs no change, even while that folder holds one module or does not exist. The other checks need at least one module: with none, the table list and the use cases are empty, and `pnpm check` does not pass.

## What to read next

[Troubleshooting](troubleshooting.md), when something does not work.
