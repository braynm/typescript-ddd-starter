import { describe, expect, it } from 'vitest'
import { listOrders } from './list-orders'
import { expectOk } from '@/shared/result/testing'
import { ADA_AT_ACME, GLOBEX, OTHER_ORDER_ID, aDraftOrder, aPlacedOrder } from '../../../../test/builders'
import { makeFakeOrderRepo } from '../../../../test/fakes'

describe('listOrders', () => {
  it("lists only the caller's organization's orders", async () => {
    const acmeOrder = aPlacedOrder()
    const globexOrder = aDraftOrder({ id: OTHER_ORDER_ID, organizationId: GLOBEX })
    const orders = makeFakeOrderRepo([acmeOrder, globexOrder])

    expect(expectOk(await listOrders({ orders })(ADA_AT_ACME))).toEqual([acmeOrder])
  })

  it('lists nothing for an organization without orders', async () => {
    const orders = makeFakeOrderRepo([aDraftOrder({ organizationId: GLOBEX })])

    expect(expectOk(await listOrders({ orders })(ADA_AT_ACME))).toEqual([])
  })
})
