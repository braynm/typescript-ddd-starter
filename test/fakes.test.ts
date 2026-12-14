import { describe, expect, it } from 'vitest'
import { ACME, GADGET, GLOBEX, WIDGET, WIDGET_PRICE } from './builders'
import { orderRepositoryContract } from './contracts/order-repository'
import { productRepositoryContract } from './contracts/product-repository'
import { makeFakeOrderRepo, makeFakeProductPrices, makeFakeProductRepo } from './fakes'
import { expectErr, expectOk } from '@/shared/result/testing'

describe('makeFakeOrderRepo', () => {
  orderRepositoryContract((seed) => Promise.resolve(makeFakeOrderRepo(seed)))
})

describe('makeFakeProductRepo', () => {
  productRepositoryContract((seed) => Promise.resolve(makeFakeProductRepo(seed)))
})

describe('makeFakeProductPrices', () => {
  const prices = makeFakeProductPrices(new Map([[WIDGET, WIDGET_PRICE]]))

  it('returns the price of a sku on the list', async () => {
    expect(expectOk(await prices.priceOf(ACME, WIDGET))).toBe(WIDGET_PRICE)
  })

  it('returns UnknownSku for a sku that is not on the list, and for any sku of another organization', async () => {
    expect(expectErr(await prices.priceOf(ACME, GADGET), 'UnknownSku').sku).toBe(GADGET)
    expectErr(await prices.priceOf(GLOBEX, WIDGET), 'UnknownSku')
  })
})
