import { describe, expect, it } from 'vitest'
import { cancelOrder } from './cancel-order'
import type { OrderRepository } from './ports'
import { expectErr, expectOk } from '@/shared/result/testing'
import {
  ACME,
  GLOBEX,
  GRACE_AT_ACME,
  LATER,
  MUCH_LATER,
  ORDER_ID,
  aCancelledOrder,
  aDraftWithLines,
  aPlacedOrder
} from '../../../../test/builders'
import { makeFakeOrderRepo } from '../../../../test/fakes'

const clock = { now: () => MUCH_LATER }

describe('cancelOrder', () => {
  it('cancels a draft, which was never placed', async () => {
    const draft = aDraftWithLines()
    const orders = makeFakeOrderRepo([draft])

    const cancelled = expectOk(await cancelOrder({ orders, clock })(GRACE_AT_ACME, ORDER_ID))

    expect(cancelled).toEqual({
      ...draft,
      status: 'cancelled',
      placedAt: null,
      cancelledAt: MUCH_LATER,
      updatedAt: MUCH_LATER,
      version: 1
    })
    expect(expectOk(await orders.findById(ACME, ORDER_ID))).toEqual(cancelled)
  })

  it('cancels a placed order, keeping when it was placed', async () => {
    const orders = makeFakeOrderRepo([aPlacedOrder()])

    const cancelled = expectOk(await cancelOrder({ orders, clock })(GRACE_AT_ACME, ORDER_ID))

    expect(cancelled).toMatchObject({ status: 'cancelled', placedAt: LATER, cancelledAt: MUCH_LATER, version: 1 })
    expect(expectOk(await orders.findById(ACME, ORDER_ID))).toEqual(cancelled)
  })

  it('returns an already cancelled order as it is and saves nothing, so a retry is safe', async () => {
    const already = aCancelledOrder()
    const repo = makeFakeOrderRepo([already])
    let updates = 0
    const orders: OrderRepository = {
      ...repo,
      update: (order) => {
        updates += 1
        return repo.update(order)
      }
    }
    const muchLater = { now: () => new Date('2027-01-01T00:00:00.000Z') }

    const again = expectOk(await cancelOrder({ orders, clock: muchLater })(GRACE_AT_ACME, ORDER_ID))

    expect(again).toEqual(already)
    expect(updates).toBe(0)
  })

  it("returns OrderNotFound for another organization's order, and leaves it unchanged", async () => {
    const globexOrder = aPlacedOrder({ organizationId: GLOBEX })
    const orders = makeFakeOrderRepo([globexOrder])

    expectErr(await cancelOrder({ orders, clock })(GRACE_AT_ACME, ORDER_ID), 'OrderNotFound')

    expect(expectOk(await orders.findById(GLOBEX, ORDER_ID))).toEqual(globexOrder)
  })
})
