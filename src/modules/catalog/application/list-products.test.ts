import { describe, expect, it } from 'vitest'
import { listProducts } from './list-products'
import { expectOk } from '@/shared/result/testing'
import { ADA_AT_ACME, GLOBEX, aGadget, aProduct, testUuid } from '../../../../test/builders'
import { ProductId } from '../domain/values'
import { makeFakeProductRepo } from '../../../../test/fakes'

describe('listProducts', () => {
  it("lists only the caller's organization's products", async () => {
    const globexWidget = aProduct({ id: ProductId.parse(testUuid(3)), organizationId: GLOBEX })
    const products = makeFakeProductRepo([aProduct(), aGadget(), globexWidget])

    expect(expectOk(await listProducts({ products })(ADA_AT_ACME))).toEqual([aGadget(), aProduct()])
  })
})
