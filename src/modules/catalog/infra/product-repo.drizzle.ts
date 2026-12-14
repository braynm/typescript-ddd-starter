import { Result } from 'better-result'
import { and, eq } from 'drizzle-orm'
import type { ProductRepository } from '../application/ports'
import { ProductNotFound, SkuNotInCatalog, SkuTaken, type Product } from '../domain/product'
import { toProduct, toRow } from './product-mapper'
import { asDbError, isUniqueViolation, query, type DbError, type DbFailure } from '@/shared/db/query'
import { products } from '@/shared/db/schema/catalog'
import type { Conn } from '@/shared/db/transaction'

// The name of the unique (organization_id, sku), from the schema
const SKU_UNIQUE = 'products_organization_sku_unique'

// The one way insert is expected to fail. Any other violation is a bug, so it becomes a DbError.
const insertError =
  ({ sku }: Product) =>
  (error: DbFailure): SkuTaken | DbError =>
    isUniqueViolation(error, SKU_UNIQUE)
      ? new SkuTaken({ sku, message: `A product with SKU ${sku} already exists` })
      : asDbError(error)

// For a call that expects no violation
const run = <T>(op: string, call: () => Promise<T>) => query(op, call).then(Result.mapError(asDbError))

export const makeProductRepo = (conn: Conn): ProductRepository => ({
  listByOrganization: (organizationId) =>
    Result.gen(async function* () {
      const rows = yield* Result.await(
        run('products.listByOrganization', () =>
          conn.query.products.findMany({
            where: { organizationId },
            // "C" compares character codes. The database's own collation depends on how Postgres was built,
            // so the same list would come back in another order on another server: A-1, A1 on one, A1, A-1 on the next.
            orderBy: (product, { sql }) => sql`${product.sku} collate "C"`
          })
        )
      )
      return Result.all(rows.map(toProduct))
    }),

  findById: (organizationId, id) =>
    Result.gen(async function* () {
      const row = yield* Result.await(
        run('products.findById', () => conn.query.products.findFirst({ where: { id, organizationId } }))
      )
      if (row === undefined) {
        return Result.err(new ProductNotFound({ productId: id, message: `Product ${id} not found` }))
      }
      return toProduct(row)
    }),

  findBySku: (organizationId, sku) =>
    Result.gen(async function* () {
      const row = yield* Result.await(
        run('products.findBySku', () => conn.query.products.findFirst({ where: { organizationId, sku } }))
      )
      if (row === undefined) {
        return Result.err(new SkuNotInCatalog({ sku, message: `No product with SKU ${sku}` }))
      }
      return toProduct(row)
    }),

  insert: (product) =>
    query('products.insert', () => conn.insert(products).values(toRow(product)))
      .then(Result.map(() => undefined))
      .then(Result.mapError(insertError(product))),

  // Matches the organization too, so a product can never be saved into another organization's catalog
  update: (product) =>
    Result.gen(async function* () {
      const matched = yield* Result.await(
        run('products.update', () =>
          conn
            .update(products)
            .set(toRow(product))
            .where(and(eq(products.id, product.id), eq(products.organizationId, product.organizationId)))
            .returning({ id: products.id })
        )
      )
      // Without this, a save that matched no row would report success with nothing stored
      if (matched.length === 0) {
        return Result.err(new ProductNotFound({ productId: product.id, message: `Product ${product.id} not found` }))
      }
      return Result.ok()
    })
})
