import type { Result } from 'better-result'
import type { DraftOrder, Order, OrderConflict, OrderNotFound, OrderReferenceTaken, UnknownSku } from '../domain/order'
import type { OrderId } from '../domain/values'
import type { CorruptRecord } from '@/shared/db/corrupt-record'
import type { DbError } from '@/shared/db/query'
import type { OrganizationId } from '@/shared/ids'
import type { Money, Sku } from '@/shared/values'

// What the order use cases need from storage. infra/ implements it with Drizzle, and tests use an in-memory version.
// test/contracts/order-repository.ts holds the rules both follow.
export interface OrderRepository {
  listByOrganization: (organizationId: OrganizationId) => Promise<Result<readonly Order[], CorruptRecord | DbError>>
  // An order of another organization is OrderNotFound, the same as one that doesn't exist
  findById: (
    organizationId: OrganizationId,
    id: OrderId
  ) => Promise<Result<Order, OrderNotFound | CorruptRecord | DbError>>
  // A reference is unique within an organization
  insert: (order: DraftOrder) => Promise<Result<void, OrderReferenceTaken | DbError>>
  // Saves the whole order, lines included, as version + 1, but only if storage still holds order.version.
  // Otherwise someone saved it first: nothing changes, and the caller gets OrderConflict.
  update: (order: Order) => Promise<Result<void, OrderConflict | DbError>>
}

// What the order use cases need to know about products: the price of a sku, and nothing else.
// The order module declares this port in its own words. src/use-cases.ts plugs the catalog module in behind it,
// so neither module imports the other.
export interface ProductPrices {
  priceOf: (organizationId: OrganizationId, sku: Sku) => Promise<Result<Money, UnknownSku | CorruptRecord | DbError>>
}
