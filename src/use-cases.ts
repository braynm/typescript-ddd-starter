import { Result } from 'better-result'
import type { ProductRepository } from '@/modules/catalog/application/ports'
import { makeCatalogUseCases, type CatalogUseCases } from '@/modules/catalog/application/use-cases'
import type { OrderRepository, ProductPrices } from '@/modules/order/application/ports'
import { makeOrderUseCases } from '@/modules/order/application/use-cases'
import { UnknownSku } from '@/modules/order/domain/order'
import type { Clock, Ids } from '@/shared/ports'

// The one file that knows more than one module. A module never imports another module (eslint.config.js),
// so when one needs something from another, it declares a port and this file adapts the other module to it.

// The order module's ProductPrices, answered by the catalog. The catalog's error becomes the order's own,
// so the order module never sees a catalog type.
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

// Every adapter the use cases run on. container.ts fills it with the real ones, and test/app.ts with fakes.
export type UseCaseDeps = Readonly<{ orders: OrderRepository; products: ProductRepository; clock: Clock; ids: Ids }>

// Every module's use cases. Each module gets exactly what it asks for, never the whole of deps.
export const makeUseCases = (deps: UseCaseDeps) => {
  const catalog = makeCatalogUseCases({ products: deps.products, clock: deps.clock, ids: deps.ids })
  const orders = makeOrderUseCases({
    orders: deps.orders,
    prices: pricesFromCatalog(catalog),
    clock: deps.clock,
    ids: deps.ids
  })
  return { catalog, orders }
}

export type UseCases = ReturnType<typeof makeUseCases>
