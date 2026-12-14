import { TaggedError } from 'better-result'
import type { ProductId, ProductName } from './values'
import type { OrganizationId, UserId } from '@/shared/ids'
import type { Money, Sku } from '@/shared/values'

export class ProductNotFound extends TaggedError('ProductNotFound')<{
  productId: ProductId
  message: string
}> {}

export class SkuTaken extends TaggedError('SkuTaken')<{
  sku: Sku
  message: string
}> {}

export class SkuNotInCatalog extends TaggedError('SkuNotInCatalog')<{
  sku: Sku
  message: string
}> {}

// A thin model on purpose. A product has no states, and no rule beyond what its value objects already check,
// so it is one type and two functions. Not every module needs what the order module has.
export type Product = Readonly<{
  id: ProductId
  organizationId: OrganizationId
  sku: Sku
  name: ProductName
  price: Money
  createdBy: UserId
  createdAt: Date
  updatedAt: Date
}>

export const createProduct = (input: {
  id: ProductId
  organizationId: OrganizationId
  sku: Sku
  name: ProductName
  price: Money
  by: UserId
  now: Date
}): Product => ({
  id: input.id,
  organizationId: input.organizationId,
  sku: input.sku,
  name: input.name,
  price: input.price,
  createdBy: input.by,
  createdAt: input.now,
  updatedAt: input.now
})

export const changePrice = (product: Product, price: Money, now: Date): Product => ({
  ...product,
  price,
  updatedAt: now
})
