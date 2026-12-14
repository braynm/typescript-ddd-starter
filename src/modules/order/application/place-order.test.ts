import { describe, expect, it } from 'vitest'
import { placeOrder } from './place-order'
import { expectErr, expectOk } from '@/shared/result/testing'
import {
  ACME,
  GLOBEX,
  GRACE_AT_ACME,
  MUCH_LATER,
  ORDER_ID,
  OTHER_ORDER_ID,
  aCancelledOrder,
  aDraftOrder,
  aDraftWithLines,
  aPlacedOrder
} from '../../../../test/builders'
import { makeFakeOrderRepo } from '../../../../test/fakes'

const clock = { now: () => MUCH_LATER }

describe('placeOrder', () => {
  it('places a draft that has lines, saves it as the next version, and returns what is now stored', async () => {
    const draft = aDraftWithLines()
    const orders = makeFakeOrderRepo([draft])

    const placed = expectOk(await placeOrder({ orders, clock })(GRACE_AT_ACME, ORDER_ID))

    expect(placed).toEqual({ ...draft, status: 'placed', placedAt: MUCH_LATER, updatedAt: MUCH_LATER, version: 1 })
    expect(expectOk(await orders.findById(ACME, ORDER_ID))).toEqual(placed)
  })

  it('returns EmptyOrder for a draft without lines, and leaves it a draft', async () => {
    const draft = aDraftOrder()
    const orders = makeFakeOrderRepo([draft])

    expectErr(await placeOrder({ orders, clock })(GRACE_AT_ACME, ORDER_ID), 'EmptyOrder')

    expect(expectOk(await orders.findById(ACME, ORDER_ID))).toEqual(draft)
  })

  it.each([
    ['placed', aPlacedOrder()],
    ['cancelled', aCancelledOrder()]
  ] as const)('returns OrderNotDraft for a %s order, and leaves it unchanged', async (status, order) => {
    const orders = makeFakeOrderRepo([order])

    const error = expectErr(await placeOrder({ orders, clock })(GRACE_AT_ACME, ORDER_ID), 'OrderNotDraft')

    expect(error.status).toBe(status)
    expect(expectOk(await orders.findById(ACME, ORDER_ID))).toEqual(order)
  })

  it('returns OrderNotFound for a missing order, and for one of another organization', async () => {
    const orders = makeFakeOrderRepo([aDraftWithLines([], { organizationId: GLOBEX })])

    expectErr(await placeOrder({ orders, clock })(GRACE_AT_ACME, OTHER_ORDER_ID), 'OrderNotFound')
    expectErr(await placeOrder({ orders, clock })(GRACE_AT_ACME, ORDER_ID), 'OrderNotFound')
  })
})
