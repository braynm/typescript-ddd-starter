import { Result } from 'better-result'
import { ACME } from './builders'
import type { ProductRepository } from '@/modules/catalog/application/ports'
import { ProductNotFound, SkuNotInCatalog, SkuTaken, type Product } from '@/modules/catalog/domain/product'
import type { ProductId } from '@/modules/catalog/domain/values'
import type { OrderRepository, ProductPrices } from '@/modules/order/application/ports'
import { OrderConflict, OrderNotFound, OrderReferenceTaken, UnknownSku, type Order } from '@/modules/order/domain/order'
import type { OrderId } from '@/modules/order/domain/values'
import type { OrganizationId } from '@/shared/ids'
import type { Money, Sku } from '@/shared/values'

// An in-memory OrderRepository. test/contracts/order-repository.ts holds the rules it shares
// with the Drizzle repository, and both run those same tests.
export const makeFakeOrderRepo = (seed: readonly Order[] = []): OrderRepository => {
  const orders = new Map<OrderId, Order>(seed.map((order) => [order.id, order]))

  return {
    // Oldest first, as the Drizzle repository sorts them
    listByOrganization: (organizationId) =>
      Promise.resolve(
        Result.ok(
          [...orders.values()]
            .filter((order) => order.organizationId === organizationId)
            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
        )
      ),

    findById: (organizationId, id) => {
      const order = orders.get(id)
      return Promise.resolve(
        order !== undefined && order.organizationId === organizationId
          ? Result.ok(order)
          : Result.err(new OrderNotFound({ orderId: id, message: `Order ${id} not found` }))
      )
    },

    // Like the unique (organization_id, reference): every stored order counts, whatever its state
    insert: (order) => {
      const taken = [...orders.values()].some(
        (other) => other.organizationId === order.organizationId && other.reference === order.reference
      )
      if (taken) {
        return Promise.resolve(
          Result.err(
            new OrderReferenceTaken({
              reference: order.reference,
              message: `An order with reference ${order.reference} already exists`
            })
          )
        )
      }
      orders.set(order.id, order)
      return Promise.resolve(Result.ok())
    },

    // Like UPDATE ... WHERE id = $1 AND version = $2: an order that is not stored, or stored at another version, matches nothing
    update: (order) => {
      const stored = orders.get(order.id)
      if (stored?.organizationId !== order.organizationId || stored.version !== order.version) {
        return Promise.resolve(
          Result.err(
            new OrderConflict({
              orderId: order.id,
              message: `Order ${order.id} was changed by someone else. Reload it.`
            })
          )
        )
      }
      orders.set(order.id, { ...order, version: order.version + 1 })
      return Promise.resolve(Result.ok())
    }
  }
}

// An in-memory ProductRepository. test/contracts/product-repository.ts holds the rules it shares with the Drizzle repository.
export const makeFakeProductRepo = (seed: readonly Product[] = []): ProductRepository => {
  const products = new Map<ProductId, Product>(seed.map((product) => [product.id, product]))
  const inOrganization = (organizationId: OrganizationId) =>
    [...products.values()].filter((product) => product.organizationId === organizationId)

  return {
    // By sku, compared by character code, as the Drizzle repository sorts them
    listByOrganization: (organizationId) =>
      Promise.resolve(Result.ok(inOrganization(organizationId).sort((a, b) => (a.sku < b.sku ? -1 : 1)))),

    findById: (organizationId, id) => {
      const product = products.get(id)
      return Promise.resolve(
        product !== undefined && product.organizationId === organizationId
          ? Result.ok(product)
          : Result.err(new ProductNotFound({ productId: id, message: `Product ${id} not found` }))
      )
    },

    findBySku: (organizationId, sku) => {
      const product = inOrganization(organizationId).find((candidate) => candidate.sku === sku)
      return Promise.resolve(
        product !== undefined
          ? Result.ok(product)
          : Result.err(new SkuNotInCatalog({ sku, message: `No product with SKU ${sku}` }))
      )
    },

    // Like the unique (organization_id, sku)
    insert: (product) => {
      if (inOrganization(product.organizationId).some((other) => other.sku === product.sku)) {
        return Promise.resolve(
          Result.err(new SkuTaken({ sku: product.sku, message: `A product with SKU ${product.sku} already exists` }))
        )
      }
      products.set(product.id, product)
      return Promise.resolve(Result.ok())
    },

    // Like UPDATE ... WHERE id = $1 AND organization_id = $2: a product that is not stored there stays not stored
    update: (product) => {
      if (products.get(product.id)?.organizationId !== product.organizationId) {
        return Promise.resolve(
          Result.err(new ProductNotFound({ productId: product.id, message: `Product ${product.id} not found` }))
        )
      }
      products.set(product.id, product)
      return Promise.resolve(Result.ok())
    }
  }
}

// An in-memory ProductPrices for the order use case tests: one organization's price list, Acme's by default.
// The real one is the catalog module behind pricesFromCatalog in src/use-cases.ts.
export const makeFakeProductPrices = (
  prices: ReadonlyMap<Sku, Money>,
  organizationId: OrganizationId = ACME
): ProductPrices => ({
  priceOf: (askedFor, sku) => {
    const price = askedFor === organizationId ? prices.get(sku) : undefined
    return Promise.resolve(
      price !== undefined
        ? Result.ok(price)
        : Result.err(new UnknownSku({ sku, message: `No product with SKU ${sku} in the catalog` }))
    )
  }
})
