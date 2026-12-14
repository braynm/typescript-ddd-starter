import type { Product } from '../domain/product'

export const toProductResponse = (product: Product) => ({
  id: product.id,
  sku: product.sku,
  name: product.name,
  priceCents: product.price,
  createdBy: product.createdBy,
  createdAt: product.createdAt,
  updatedAt: product.updatedAt
})
