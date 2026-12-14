import { Result, TaggedError } from 'better-result'
import type { OrderId, OrderReference, Quantity } from './values'
import type { OrganizationId, UserId } from '@/shared/ids'
import type { Money, Sku } from '@/shared/values'

export class OrderNotFound extends TaggedError('OrderNotFound')<{
  orderId: OrderId
  message: string
}> {}

export class OrderNotDraft extends TaggedError('OrderNotDraft')<{
  orderId: OrderId
  status: Order['status']
  message: string
}> {}

export class SkuAlreadyOnOrder extends TaggedError('SkuAlreadyOnOrder')<{
  orderId: OrderId
  sku: Sku
  message: string
}> {}

export class EmptyOrder extends TaggedError('EmptyOrder')<{
  orderId: OrderId
  message: string
}> {}

export class OrderReferenceTaken extends TaggedError('OrderReferenceTaken')<{
  reference: OrderReference
  message: string
}> {}

// Someone else saved the order between this request's load and its save
export class OrderConflict extends TaggedError('OrderConflict')<{
  orderId: OrderId
  message: string
}> {}

// The order asked for the price of a sku that nothing sells
export class UnknownSku extends TaggedError('UnknownSku')<{
  sku: Sku
  message: string
}> {}

export type OrderLine = Readonly<{ sku: Sku; quantity: Quantity; unitPrice: Money }>

type OrderFields = Readonly<{
  id: OrderId
  organizationId: OrganizationId
  reference: OrderReference
  lines: readonly OrderLine[]
  createdBy: UserId
  createdAt: Date
  updatedAt: Date
  // The optimistic-concurrency token. The functions here carry it through unchanged: only the repository advances it.
  version: number
}>

// Each state is its own type, so a function can ask for the state it needs. place() takes a DraftOrder:
// placing a cancelled order is not a runtime error to handle, it does not compile.
export type DraftOrder = OrderFields & Readonly<{ status: 'draft' }>
export type PlacedOrder = OrderFields & Readonly<{ status: 'placed'; placedAt: Date }>
export type CancelledOrder = OrderFields & Readonly<{ status: 'cancelled'; placedAt: Date | null; cancelledAt: Date }>
export type Order = DraftOrder | PlacedOrder | CancelledOrder

export const openDraft = (input: {
  id: OrderId
  organizationId: OrganizationId
  reference: OrderReference
  by: UserId
  now: Date
}): DraftOrder => ({
  id: input.id,
  organizationId: input.organizationId,
  reference: input.reference,
  status: 'draft',
  lines: [],
  createdBy: input.by,
  createdAt: input.now,
  updatedAt: input.now,
  version: 0
})

export const addLine = (order: DraftOrder, line: OrderLine, now: Date): Result<DraftOrder, SkuAlreadyOnOrder> => {
  if (order.lines.some((existing) => existing.sku === line.sku)) {
    return Result.err(
      new SkuAlreadyOnOrder({
        orderId: order.id,
        sku: line.sku,
        message: `Order ${order.id} already has a line for ${line.sku}`
      })
    )
  }
  return Result.ok({ ...order, lines: [...order.lines, line], updatedAt: now })
}

export const place = (order: DraftOrder, now: Date): Result<PlacedOrder, EmptyOrder> => {
  if (order.lines.length === 0) {
    return Result.err(new EmptyOrder({ orderId: order.id, message: `Order ${order.id} has no lines` }))
  }
  return Result.ok({ ...order, status: 'placed', placedAt: now, updatedAt: now })
}

export const cancel = (order: DraftOrder | PlacedOrder, now: Date): CancelledOrder => ({
  ...order,
  status: 'cancelled',
  placedAt: order.status === 'placed' ? order.placedAt : null,
  cancelledAt: now,
  updatedAt: now
})

// The one runtime check: an order loaded from storage can be in any state.
export const requireDraft = (order: Order): Result<DraftOrder, OrderNotDraft> => {
  if (order.status === 'draft') return Result.ok(order)
  return Result.err(
    new OrderNotDraft({
      orderId: order.id,
      status: order.status,
      message: `Order ${order.id} is ${order.status}, and only a draft can change`
    })
  )
}

export const orderTotal = (order: Order): number =>
  order.lines.reduce((total, line) => total + line.quantity * line.unitPrice, 0)
