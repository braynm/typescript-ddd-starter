import { orderTotal, type Order } from '../domain/order'

// The order as the API shows it. A separate shape from the domain's, so either can change without the other.
// version stays inside: it would only help a client that sends it back, and no route takes it yet.
export const toOrderResponse = (order: Order) => ({
  id: order.id,
  reference: order.reference,
  status: order.status,
  lines: order.lines.map((line) => ({ sku: line.sku, quantity: line.quantity, unitPriceCents: line.unitPrice })),
  totalCents: orderTotal(order),
  placedAt: order.status === 'draft' ? null : order.placedAt,
  cancelledAt: order.status === 'cancelled' ? order.cancelledAt : null,
  createdBy: order.createdBy,
  createdAt: order.createdAt,
  updatedAt: order.updatedAt
})
