import type { Result } from 'better-result'
import { z } from 'zod'
import type { Product } from '../domain/product'
import { ProductId, ProductName } from '../domain/values'
import { CorruptRecord } from '@/shared/db/corrupt-record'
import type { products } from '@/shared/db/schema/catalog'
import { OrganizationId, UserId } from '@/shared/ids'
import { parseWith } from '@/shared/result/parse'
import { Money, Sku } from '@/shared/values'

type ProductRow = typeof products.$inferSelect
type NewProductRow = typeof products.$inferInsert

const ProductFromRow = z
  .object({
    id: ProductId,
    organizationId: OrganizationId,
    sku: Sku,
    name: ProductName,
    priceCents: Money,
    createdBy: UserId,
    createdAt: z.date(),
    updatedAt: z.date()
  })
  .transform(({ priceCents, ...row }): Product => ({ ...row, price: priceCents }))

export const toProduct = (row: ProductRow): Result<Product, CorruptRecord> =>
  parseWith(ProductFromRow)(row).mapError(
    (error) => new CorruptRecord({ table: 'products', id: row.id, message: error.message })
  )

export const toRow = (product: Product): NewProductRow => ({
  id: product.id,
  organizationId: product.organizationId,
  sku: product.sku,
  name: product.name,
  priceCents: product.price,
  createdBy: product.createdBy,
  createdAt: product.createdAt,
  updatedAt: product.updatedAt
})
