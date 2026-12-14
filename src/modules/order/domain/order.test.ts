import { describe, expect, it } from 'vitest'
import { addLine, cancel, openDraft, orderTotal, place, requireDraft } from './order'
import { OrderReference, Quantity } from './values'
import { expectErr, expectOk } from '@/shared/result/testing'
import { Money } from '@/shared/values'
import {
  ACME,
  ADA,
  GADGET,
  LATER,
  MUCH_LATER,
  NOW,
  ORDER_ID,
  WIDGET,
  aCancelledOrder,
  aDraftOrder,
  aDraftWithLines,
  aLine,
  aPlacedOrder
} from '../../../../test/builders'

describe('openDraft', () => {
  it('opens an empty draft at version 0, recording who opened it and when', () => {
    const order = openDraft({
      id: ORDER_ID,
      organizationId: ACME,
      reference: OrderReference.parse('PO-1001'),
      by: ADA,
      now: NOW
    })

    expect(order).toEqual({
      id: ORDER_ID,
      organizationId: ACME,
      reference: 'PO-1001',
      status: 'draft',
      lines: [],
      createdBy: ADA,
      createdAt: NOW,
      updatedAt: NOW,
      version: 0
    })
  })
})

describe('addLine', () => {
  it('adds the line after the ones already there, and records when', () => {
    const draft = aDraftWithLines([aLine({ sku: WIDGET })])
    const gadgets = aLine({ sku: GADGET, quantity: Quantity.parse(5) })

    const changed = expectOk(addLine(draft, gadgets, LATER))

    expect(changed).toEqual({ ...draft, lines: [aLine({ sku: WIDGET }), gadgets], updatedAt: LATER })
  })

  it('returns SkuAlreadyOnOrder for a sku the order already has, whatever the quantity or price', () => {
    const draft = aDraftWithLines([aLine({ sku: WIDGET })])
    const again = aLine({ sku: WIDGET, quantity: Quantity.parse(9), unitPrice: Money.parse(1) })

    const error = expectErr(addLine(draft, again, LATER), 'SkuAlreadyOnOrder')

    expect(error.orderId).toBe(draft.id)
    expect(error.sku).toBe(WIDGET)
  })

  it('leaves the draft it was given unchanged', () => {
    const draft = aDraftOrder()

    expectOk(addLine(draft, aLine(), LATER))

    expect(draft.lines).toEqual([])
    expect(draft.updatedAt).toEqual(NOW)
  })
})

describe('place', () => {
  it('places a draft that has lines, recording when', () => {
    const draft = aDraftWithLines()

    const placed = expectOk(place(draft, LATER))

    expect(placed).toEqual({ ...draft, status: 'placed', placedAt: LATER, updatedAt: LATER })
  })

  it('returns EmptyOrder for a draft without lines', () => {
    const error = expectErr(place(aDraftOrder(), LATER), 'EmptyOrder')

    expect(error.orderId).toBe(ORDER_ID)
  })

  it('refuses at compile time an order that is not a draft', () => {
    // pnpm typecheck verifies these lines: place takes a DraftOrder
    // @ts-expect-error a placed order cannot be placed again
    expect(() => place(aPlacedOrder(), LATER)).not.toThrow()
    // @ts-expect-error a cancelled order cannot be placed
    expect(() => place(aCancelledOrder(), LATER)).not.toThrow()
  })
})

describe('cancel', () => {
  it('cancels a draft, which was never placed', () => {
    const draft = aDraftWithLines()

    expect(cancel(draft, LATER)).toEqual({
      ...draft,
      status: 'cancelled',
      placedAt: null,
      cancelledAt: LATER,
      updatedAt: LATER
    })
  })

  it('cancels a placed order, keeping when it was placed', () => {
    const placed = aPlacedOrder()

    expect(cancel(placed, MUCH_LATER)).toEqual({
      ...placed,
      status: 'cancelled',
      placedAt: LATER,
      cancelledAt: MUCH_LATER,
      updatedAt: MUCH_LATER
    })
  })

  it('refuses at compile time an order that is already cancelled', () => {
    // pnpm typecheck verifies this line: cancel takes a draft or a placed order
    // @ts-expect-error a cancelled order cannot be cancelled again
    expect(() => cancel(aCancelledOrder(), LATER)).not.toThrow()
  })
})

describe('requireDraft', () => {
  it('returns a draft as a DraftOrder', () => {
    const draft = aDraftOrder()

    expect(expectOk(requireDraft(draft))).toBe(draft)
  })

  it.each([
    ['placed', aPlacedOrder()],
    ['cancelled', aCancelledOrder()]
  ] as const)('returns OrderNotDraft for a %s order, naming its state', (status, order) => {
    const error = expectErr(requireDraft(order), 'OrderNotDraft')

    expect(error.orderId).toBe(order.id)
    expect(error.status).toBe(status)
  })
})

describe('orderTotal', () => {
  it('is 0 for an order without lines', () => {
    expect(orderTotal(aDraftOrder())).toBe(0)
  })

  it('adds up quantity times unit price over every line, in cents', () => {
    const order = aDraftWithLines([
      aLine({ sku: WIDGET, quantity: Quantity.parse(2), unitPrice: Money.parse(1250) }),
      aLine({ sku: GADGET, quantity: Quantity.parse(3), unitPrice: Money.parse(99) })
    ])

    expect(orderTotal(order)).toBe(2797)
  })
})
