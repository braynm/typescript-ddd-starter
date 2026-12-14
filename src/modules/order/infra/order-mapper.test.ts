import { describe, expect, it } from 'vitest'
import { toOrder, toRows } from './order-mapper'
import type { orderLines, orders } from '@/shared/db/schema/order'
import { expectErr, expectOk } from '@/shared/result/testing'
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
import { cancel } from '../domain/order'

type OrderRow = typeof orders.$inferSelect
type OrderLineRow = typeof orderLines.$inferSelect
type RowWithLines = OrderRow & { lines: OrderLineRow[] }

const aLineRow = (overrides: Partial<OrderLineRow> = {}): OrderLineRow => ({
  orderId: ORDER_ID,
  position: 0,
  sku: 'WIDGET-1',
  quantity: 2,
  unitPriceCents: 1250,
  ...overrides
})

// The rows that hold aDraftWithLines() from test/builders.ts
const aRow = (overrides: Partial<RowWithLines> = {}): RowWithLines => ({
  id: ORDER_ID,
  organizationId: ACME,
  reference: 'PO-1001',
  status: 'draft',
  createdBy: ADA,
  createdAt: NOW,
  updatedAt: NOW,
  placedAt: null,
  cancelledAt: null,
  version: 0,
  lines: [aLineRow()],
  ...overrides
})

describe('toOrder', () => {
  it('reads a draft row with its lines', () => {
    expect(expectOk(toOrder(aRow()))).toEqual(aDraftWithLines())
  })

  it('reads a draft without lines', () => {
    expect(expectOk(toOrder(aRow({ lines: [] })))).toEqual(aDraftOrder())
  })

  it('reads a placed row', () => {
    const row = aRow({ status: 'placed', placedAt: LATER, updatedAt: LATER })

    expect(expectOk(toOrder(row))).toEqual(aPlacedOrder())
  })

  it('refuses a placed row without lines, which place() never produces', () => {
    const row = aRow({ status: 'placed', placedAt: LATER, updatedAt: LATER, lines: [] })

    expect(expectErr(toOrder(row), 'CorruptRecord')).toMatchObject({ table: 'orders', id: ORDER_ID })
  })

  it('reads a cancelled row that was placed first', () => {
    const row = aRow({ status: 'cancelled', placedAt: LATER, cancelledAt: MUCH_LATER, updatedAt: MUCH_LATER })

    expect(expectOk(toOrder(row))).toEqual(aCancelledOrder())
  })

  it('reads a cancelled row that was never placed', () => {
    const row = aRow({ status: 'cancelled', cancelledAt: LATER, updatedAt: LATER })

    expect(expectOk(toOrder(row))).toEqual(cancel(aDraftWithLines(), LATER))
  })

  it('gives a draft and a placed order only the fields their state has', () => {
    expect(expectOk(toOrder(aRow()))).not.toHaveProperty('placedAt')
    expect(expectOk(toOrder(aRow({ status: 'placed', placedAt: LATER })))).not.toHaveProperty('cancelledAt')
  })

  it.each([
    ['a draft with placed_at', { placedAt: LATER }, 'placedAt'],
    ['a placed order without placed_at', { status: 'placed' }, 'placedAt'],
    ['a placed order with cancelled_at', { status: 'placed', placedAt: LATER, cancelledAt: LATER }, 'cancelledAt'],
    ['a cancelled order without cancelled_at', { status: 'cancelled' }, 'cancelledAt'],
    ['a blank reference', { reference: ' ' }, 'reference'],
    ['a negative version', { version: -1 }, 'version'],
    ['a line with quantity 0', { lines: [aLineRow({ quantity: 0 })] }, 'quantity'],
    ['a line with a lowercase sku', { lines: [aLineRow({ sku: 'widget' })] }, 'sku'],
    ['a line with a negative price', { lines: [aLineRow({ unitPriceCents: -1 })] }, 'unitPriceCents']
  ] satisfies [string, Partial<RowWithLines>, string][])('returns CorruptRecord for %s', (_label, overrides, field) => {
    const error = expectErr(toOrder(aRow(overrides)), 'CorruptRecord')

    expect(error.table).toBe('orders')
    expect(error.id).toBe(ORDER_ID)
    expect(error.message).toContain(field)
  })
})

describe('toRows', () => {
  it('writes every column of a draft, with both timestamps null', () => {
    expect(toRows(aDraftWithLines())).toStrictEqual({
      order: (({ lines: _lines, ...row }) => row)(aRow()),
      lines: [aLineRow()]
    })
  })

  it('writes each line with its place on the order, from 0', () => {
    const order = aDraftWithLines([aLine({ sku: GADGET }), aLine({ sku: WIDGET })])

    expect(toRows(order).lines.map((line) => [line.position, line.sku])).toEqual([
      [0, 'GADGET-2'],
      [1, 'WIDGET-1']
    ])
  })

  it('writes placed_at for a placed order, and both timestamps for a cancelled one', () => {
    expect(toRows(aPlacedOrder()).order).toMatchObject({ status: 'placed', placedAt: LATER, cancelledAt: null })
    expect(toRows(aCancelledOrder()).order).toMatchObject({
      status: 'cancelled',
      placedAt: LATER,
      cancelledAt: MUCH_LATER
    })
  })

  it.each([
    ['a draft without lines', aDraftOrder()],
    ['a draft with lines', aDraftWithLines([aLine({ sku: GADGET }), aLine({ sku: WIDGET })])],
    ['a placed order', aPlacedOrder()],
    ['a cancelled order', aCancelledOrder()],
    ['an order cancelled as a draft', cancel(aDraftOrder(), LATER)]
  ])('writes rows that toOrder reads back as the same order, for %s', (_label, order) => {
    const rows = toRows(order)
    // What a select returns: every column present, nothing left to a default
    const read = { ...rows.order, lines: rows.lines } as RowWithLines

    expect(expectOk(toOrder(read))).toEqual(order)
  })
})
