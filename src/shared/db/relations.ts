import { defineRelations } from 'drizzle-orm'
import * as schema from './schema'

// What db.query can follow from one table to another
export const relations = defineRelations(schema, (r) => ({
  orders: {
    lines: r.many.orderLines({ from: r.orders.id, to: r.orderLines.orderId })
  },
  orderLines: {
    order: r.one.orders({ from: r.orderLines.orderId, to: r.orders.id })
  }
}))
