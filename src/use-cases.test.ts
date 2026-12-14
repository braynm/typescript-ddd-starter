import { Result } from 'better-result'
import { describe, expect, it } from 'vitest'
import { ACME, GADGET, GLOBEX, WIDGET, WIDGET_PRICE, aProduct } from '../test/builders'
import { makeFakeProductRepo } from '../test/fakes'
import { makeCatalogUseCases } from '@/modules/catalog/application/use-cases'
import { CorruptRecord } from '@/shared/db/corrupt-record'
import { DbError } from '@/shared/db/query'
import { expectErr, expectOk } from '@/shared/result/testing'
import { pricesFromCatalog } from './use-cases'

const clock = { now: () => new Date() }
const ids = { next: () => 'unused' }
const catalog = makeCatalogUseCases({ products: makeFakeProductRepo([aProduct()]), clock, ids })

describe('pricesFromCatalog', () => {
  it("answers the order module's question with the catalog's price", async () => {
    expect(expectOk(await pricesFromCatalog(catalog).priceOf(ACME, WIDGET))).toBe(WIDGET_PRICE)
  })

  it("turns the catalog's SkuNotInCatalog into the order module's UnknownSku", async () => {
    const error = expectErr(await pricesFromCatalog(catalog).priceOf(ACME, GADGET), 'UnknownSku')

    expect(error.sku).toBe(GADGET)
    expect(error.message).toBe('No product with SKU GADGET-2 in the catalog')
  })

  it('knows no price for a sku that only another organization sells', async () => {
    expectErr(await pricesFromCatalog(catalog).priceOf(GLOBEX, WIDGET), 'UnknownSku')
  })

  it.each([
    ['DbError', new DbError({ cause: new Error('connection refused'), message: 'products.findBySku failed' })],
    ['CorruptRecord', new CorruptRecord({ table: 'products', id: 'p1', message: 'bad price' })]
  ] as const)('passes a %s through unchanged', async (tag, failure) => {
    const failing = pricesFromCatalog({ priceOfSku: () => Promise.resolve(Result.err(failure)) })

    expect(expectErr(await failing.priceOf(ACME, WIDGET), tag)).toBe(failure)
  })
})
