import { describe, expect, it } from 'vitest'
import { priceOfSku } from './price-of-sku'
import { expectErr, expectOk } from '@/shared/result/testing'
import { Money } from '@/shared/values'
import { ACME, GADGET, GLOBEX, WIDGET, WIDGET_PRICE, aProduct, testUuid } from '../../../../test/builders'
import { ProductId } from '../domain/values'
import { makeFakeProductRepo } from '../../../../test/fakes'

describe('priceOfSku', () => {
  it("returns the price in the organization's own catalog, when two organizations sell the same sku", async () => {
    const globexWidget = aProduct({
      id: ProductId.parse(testUuid(3)),
      organizationId: GLOBEX,
      price: Money.parse(777)
    })
    const products = makeFakeProductRepo([aProduct(), globexWidget])

    expect(expectOk(await priceOfSku({ products })(ACME, WIDGET))).toBe(WIDGET_PRICE)
    expect(expectOk(await priceOfSku({ products })(GLOBEX, WIDGET))).toBe(777)
  })

  it('returns SkuNotInCatalog for a sku the organization does not sell', async () => {
    const products = makeFakeProductRepo([aProduct()])

    const error = expectErr(await priceOfSku({ products })(ACME, GADGET), 'SkuNotInCatalog')

    expect(error.sku).toBe(GADGET)
  })
})
