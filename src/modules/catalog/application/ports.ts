import type { Result } from 'better-result'
import type { Product, ProductNotFound, SkuNotInCatalog, SkuTaken } from '../domain/product'
import type { ProductId } from '../domain/values'
import type { CorruptRecord } from '@/shared/db/corrupt-record'
import type { DbError } from '@/shared/db/query'
import type { OrganizationId } from '@/shared/ids'
import type { Sku } from '@/shared/values'

// What the catalog use cases need from storage. test/contracts/product-repository.ts holds the rules
// the Drizzle repository and the in-memory fake both follow.
export interface ProductRepository {
  listByOrganization: (organizationId: OrganizationId) => Promise<Result<readonly Product[], CorruptRecord | DbError>>
  // A product of another organization is ProductNotFound, the same as one that doesn't exist
  findById: (
    organizationId: OrganizationId,
    id: ProductId
  ) => Promise<Result<Product, ProductNotFound | CorruptRecord | DbError>>
  findBySku: (
    organizationId: OrganizationId,
    sku: Sku
  ) => Promise<Result<Product, SkuNotInCatalog | CorruptRecord | DbError>>
  // A sku is unique within an organization
  insert: (product: Product) => Promise<Result<void, SkuTaken | DbError>>
  // The last save wins. A product has one field that changes, so two saves cannot lose each other's work
  // the way two saves of an order's lines can, and it needs no version.
  // A product that is not stored in its organization is ProductNotFound: update never creates one.
  update: (product: Product) => Promise<Result<void, ProductNotFound | DbError>>
}
