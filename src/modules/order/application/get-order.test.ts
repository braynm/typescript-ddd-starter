import { describe, expect, it } from 'vitest'
import { getOrder } from './get-order'
import { expectErr, expectOk } from '@/shared/result/testing'
import { ADA_AT_ACME, GLOBEX, ORDER_ID, OTHER_ORDER_ID, aPlacedOrder } from '../../../../test/builders'
import { makeFakeOrderRepo } from '../../../../test/fakes'

describe('getOrder', () => {
  it("returns an order of the caller's organization", async () => {
    const order = aPlacedOrder()
    const orders = makeFakeOrderRepo([order])

    expect(expectOk(await getOrder({ orders })(ADA_AT_ACME, ORDER_ID))).toEqual(order)
  })

  it('returns OrderNotFound for a missing order, and for one of another organization', async () => {
    const orders = makeFakeOrderRepo([aPlacedOrder({ organizationId: GLOBEX })])

    expectErr(await getOrder({ orders })(ADA_AT_ACME, OTHER_ORDER_ID), 'OrderNotFound')
    expectErr(await getOrder({ orders })(ADA_AT_ACME, ORDER_ID), 'OrderNotFound')
  })
})
