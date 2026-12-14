import { describe, expect, it } from 'vitest'
import { toProduct, toRow } from './product-mapper'
import type { products } from '@/shared/db/schema/catalog'
import { expectErr, expectOk } from '@/shared/result/testing'
import { ACME, ADA, NOW, PRODUCT_ID, aProduct } from '../../../../test/builders'

type ProductRow = typeof products.$inferSelect

// The row that holds aProduct() from test/builders.ts
const aRow = (overrides: Partial<ProductRow> = {}): ProductRow => ({
  id: PRODUCT_ID,
  organizationId: ACME,
  sku: 'WIDGET-1',
  name: 'Widget',
  priceCents: 1250,
  createdBy: ADA,
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides
})

describe('toProduct', () => {
  it('reads a row as a product, with price_cents as its price', () => {
    expect(expectOk(toProduct(aRow()))).toEqual(aProduct())
  })

  it.each([
    ['a lowercase sku', { sku: 'widget-1' }, 'sku'],
    ['a blank name', { name: ' ' }, 'name'],
    ['a negative price', { priceCents: -1 }, 'priceCents'],
    ['a creator that is not a uuid', { createdBy: 'ada' }, 'createdBy']
  ] satisfies [string, Partial<ProductRow>, string][])('returns CorruptRecord for %s', (_label, overrides, field) => {
    const error = expectErr(toProduct(aRow(overrides)), 'CorruptRecord')

    expect(error.table).toBe('products')
    expect(error.id).toBe(PRODUCT_ID)
    expect(error.message).toContain(field)
  })
})

describe('toRow', () => {
  it('writes every column', () => {
    expect(toRow(aProduct())).toStrictEqual(aRow())
  })

  it('writes a row that toProduct reads back as the same product', () => {
    expect(expectOk(toProduct(aRow(toRow(aProduct()))))).toEqual(aProduct())
  })
})
