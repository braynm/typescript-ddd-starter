# 1. Concepts

This page explains the words the rest of the docs use. Each one comes with the file in this starter that shows it, so open the file next to the explanation.

## The idea in three sentences

An application has rules that come from the business, such as "an order without lines cannot be placed". Domain-driven design says: write those rules in one place, in the business's own words, and keep them free of technical detail. Everything technical (the database, the web framework) goes around the rules and depends on them, never the other way round.

Why bother? Because the rules are the part that is hard to get right and expensive to get wrong. When they are plain functions with no database in them, you can read them in one sitting, test them in milliseconds, and change the database or the framework later without touching them.

## The words

### Domain

The subject your application is about, and the rules of that subject. In this starter the domain is ordering products.

Where: `src/modules/order/domain/` and `src/modules/catalog/domain/`.

### Module

One part of the domain that can be understood on its own. `order` and `catalog` are modules. Each has its own folder in `src/modules/` and its own tables. DDD books call this a *bounded context*.

Where: each folder in `src/modules/`. A module's tables are defined in one file of `src/shared/db/schema/`, named after the module. They sit in one folder because the tool that creates the tables reads them all from there. Only the module itself imports its file.

### Entity

A thing with an identity that stays the same while its details change. An order is still the same order after you add a line to it, because its `id` is the same.

Where: `Order` in `src/modules/order/domain/order.ts`, `Product` in `src/modules/catalog/domain/product.ts`.

### Value object

A value with rules, and no identity. A quantity of 2 is the same as any other quantity of 2. The rule for a quantity is "a whole number from 1 to 10,000". Once a value has passed its rule, the rest of the code never checks it again.

Where: `Quantity` in `src/modules/order/domain/values.ts`, `Sku` and `Money` in `src/shared/values.ts`. A SKU is a product's code, such as `WIDGET-1`. [Patterns](patterns.md#branded-types-a-value-that-proves-it-was-checked) shows how value objects work.

### Aggregate

A group of things that must always be consistent together, and are therefore loaded and saved as one. An order and its lines are one aggregate. You never save a line on its own, because a rule such as "no SKU twice on one order" needs all the lines at once.

Where: `Order` holds its `lines`. `src/modules/order/infra/order-repo.drizzle.ts` saves the order row and its lines in one transaction, so both are stored or neither is.

### Domain function

A function that applies a rule. It takes values and returns values. It reads no clock, no database, and no network, so the same input always gives the same output. This is what "pure function" means.

Where: `addLine`, `place`, and `cancel` in `src/modules/order/domain/order.ts`.

### Use case

One thing a user can do, written as a short script: load, check, apply a domain function, save. A use case decides *what happens in which order*. It does not contain the rules themselves.

Where: one file each in `src/modules/order/application/`, such as `place-order.ts`.

### Port

A description of something a use case needs from the outside, written as a TypeScript interface. "I need to find an order by id" is a port. The use case depends on the description, not on any database.

Where: `OrderRepository` and `ProductPrices` in `src/modules/order/application/ports.ts`.

### Adapter

Code that fulfils a port. There are usually two for each port: a real one, and a simple one for tests.

Where: the real one is `src/modules/order/infra/order-repo.drizzle.ts`. The test one is `makeFakeOrderRepo` in `test/fakes.ts`.

### Repository

The port for loading and saving an aggregate. It looks like a collection: `findById`, `insert`, `update`. It hides how rows are stored.

Where: `OrderRepository` (the port) and `makeOrderRepo` (the adapter).

### Organization and principal

An organization is a company or a team that uses the application. Each one sees only its own data.

A principal is who is making the request: a user id and the organization they act for. Every use case that a route calls takes one, and reads and writes only that organization's data.

Where: `src/shared/access/principal.ts`.

### Composition root

The place where the real pieces are put together when the app starts. Here it is a few small files in `src/`, each with one job.

| File | Job |
|---|---|
| `src/container.ts` | Builds the real adapters: the database pool, the logger, the repositories |
| `src/use-cases.ts` | Builds every use case from those adapters, and connects modules to each other |
| `src/app.ts` | Builds the Express app and mounts each module's routes |
| `src/main.ts` | Starts the server, and calls the shutdown on a signal or a crash |
| `src/shutdown.ts` | The steps of a shutdown, in order: stop taking requests, let the running ones finish, release the database |

A test swaps the real adapters for fakes and runs the same `use-cases.ts` and `app.ts`. That is why the use cases are not built inside the container.

## The four layers

Each module has the same four folders. Think of them as rings, with the rules in the middle.

```
        http/           routes: turn a request into a call, and a result into a response
        infra/          database code: load and save
      application/      use cases: one file per thing a user can do
    domain/             the rules: types and pure functions
```

The one rule: **a folder may import folders further in, never further out.** `http/` and `infra/` are both on the outside, and neither imports the other.

| Folder | Its job | It knows about | It does not know about |
|---|---|---|---|
| `domain/` | The rules | Only itself | The database, HTTP, any other folder |
| `application/` | What a user can do, step by step | `domain/` | The database, HTTP |
| `infra/` | Loading and saving | `domain/`, `application/`, the database | HTTP |
| `http/` | Requests and responses | `domain/`, `application/`, Express | The database |

Three more rules keep one module apart from the rest:

- A module never imports another module.
- A module's `infra/` imports its own table file, such as `@/shared/db/schema/order`. It never imports another module's file, or the list of all tables in `@/shared/db/schema`.
- A module never imports the files that wire the app together, such as `src/container.ts` or `src/use-cases.ts`. Those import the modules.

You do not have to remember any of this. `pnpm lint` fails on an import that breaks a rule and tells you which one. Try it: add `import express from 'express'` to `src/modules/order/domain/order.ts` and run `pnpm lint`.

## What to read next

[2. One request, step by step](one-request.md) follows a real request through all of these.
