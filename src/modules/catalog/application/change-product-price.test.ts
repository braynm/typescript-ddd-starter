import { describe, expect, it } from 'vitest'
import { changeProductPrice } from './change-product-price'
import { expectErr, expectOk } from '@/shared/result/testing'
import { Money } from '@/shared/values'
import { ACME, GLOBEX, GRACE_AT_ACME, LATER, OTHER_PRODUCT_ID, PRODUCT_ID, aProduct } from '../../../../test/builders'
import { makeFakeProductRepo } from '../../../../test/fakes'

const clock = { now: () => LATER }
const NEW_PRICE = Money.parse(1500)

describe('changeProductPrice', () => {
  it('saves the new price and returns the product, recording when it changed', async () => {
    const product = aProduct()
    const products = makeFakeProductRepo([product])

    const changed = expectOk(await changeProductPrice({ products, clock })(GRACE_AT_ACME, PRODUCT_ID, NEW_PRICE))

    expect(changed).toEqual({ ...product, price: 1500, updatedAt: LATER })
    expect(expectOk(await products.findById(ACME, PRODUCT_ID))).toEqual(changed)
  })

  it('returns ProductNotFound for an id that does not exist', async () => {
    const products = makeFakeProductRepo([aProduct()])

    const error = expectErr(
      await changeProductPrice({ products, clock })(GRACE_AT_ACME, OTHER_PRODUCT_ID, NEW_PRICE),
      'ProductNotFound'
    )

    expect(error.productId).toBe(OTHER_PRODUCT_ID)
  })

  it("returns ProductNotFound for another organization's product, and leaves its price unchanged", async () => {
    const globexWidget = aProduct({ organizationId: GLOBEX })
    const products = makeFakeProductRepo([globexWidget])

    expectErr(await changeProductPrice({ products, clock })(GRACE_AT_ACME, PRODUCT_ID, NEW_PRICE), 'ProductNotFound')

    expect(expectOk(await products.findById(GLOBEX, PRODUCT_ID))).toEqual(globexWidget)
  })
})
