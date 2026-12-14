import type { Result } from 'better-result'
import { z } from 'zod'
import type { Order } from '../domain/order'
import { OrderId, OrderReference, Quantity } from '../domain/values'
import { CorruptRecord } from '@/shared/db/corrupt-record'
import type { orderLines, orders } from '@/shared/db/schema/order'
import { OrganizationId, UserId } from '@/shared/ids'
import { parseWith } from '@/shared/result/parse'
import { Money, Sku } from '@/shared/values'

type OrderRow = typeof orders.$inferSelect
type OrderLineRow = typeof orderLines.$inferSelect
type NewOrderRow = typeof orders.$inferInsert
type NewOrderLineRow = typeof orderLines.$inferInsert

const LineFromRow = z
  .object({ sku: Sku, quantity: Quantity, unitPriceCents: Money })
  .transform(({ unitPriceCents, ...line }) => ({ ...line, unitPrice: unitPriceCents }))

const common = {
  id: OrderId,
  organizationId: OrganizationId,
  reference: OrderReference,
  lines: z.array(LineFromRow),
  createdBy: UserId,
  createdAt: z.date(),
  updatedAt: z.date(),
  version: z.int().min(0)
}

// The table can hold combinations the domain cannot, such as a placed order without placed_at or without lines.
// Each state says exactly what it has, so such a row fails to parse instead of becoming a wrong Order.
const OrderFromRow = z
  .discriminatedUnion('status', [
    z.object({ ...common, status: z.literal('draft'), placedAt: z.null(), cancelledAt: z.null() }),
    z.object({
      ...common,
      // place() refuses an empty order, so a placed one always has a line
      lines: common.lines.min(1),
      status: z.literal('placed'),
      placedAt: z.date(),
      cancelledAt: z.null()
    }),
    z.object({ ...common, status: z.literal('cancelled'), placedAt: z.date().nullable(), cancelledAt: z.date() })
  ])
  .transform((row): Order => {
    switch (row.status) {
      case 'draft': {
        const { placedAt: _placedAt, cancelledAt: _cancelledAt, ...draft } = row
        return draft
      }
      case 'placed': {
        const { cancelledAt: _cancelledAt, ...placed } = row
        return placed
      }
      case 'cancelled':
        return row
    }
  })

// Reads an order with its lines, already in position order
export const toOrder = (row: OrderRow & { lines: readonly OrderLineRow[] }): Result<Order, CorruptRecord> =>
  parseWith(OrderFromRow)(row).mapError(
    (error) => new CorruptRecord({ table: 'orders', id: row.id, message: error.message })
  )

// Every column is listed, even the ones $inferInsert makes optional, so none is left to a default by accident
export const toRows = (order: Order): { order: NewOrderRow; lines: NewOrderLineRow[] } => ({
  order: {
    id: order.id,
    organizationId: order.organizationId,
    reference: order.reference,
    status: order.status,
    createdBy: order.createdBy,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    placedAt: order.status === 'draft' ? null : order.placedAt,
    cancelledAt: order.status === 'cancelled' ? order.cancelledAt : null,
    version: order.version
  },
  lines: order.lines.map((line, position) => ({
    orderId: order.id,
    position,
    sku: line.sku,
    quantity: line.quantity,
    unitPriceCents: line.unitPrice
  }))
})
