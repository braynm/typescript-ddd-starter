import { foreignKey, integer, pgEnum, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'

export const orderStatus = pgEnum('order_status', ['draft', 'placed', 'cancelled'])

export const orders = pgTable(
  'orders',
  {
    id: uuid().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    reference: text().notNull(),
    status: orderStatus().notNull(),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull(),
    placedAt: timestamp('placed_at', { withTimezone: true, mode: 'date' }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true, mode: 'date' }),
    // Goes up by one on every save. A save that read an older version changes nothing.
    version: integer().notNull().default(0)
  },
  (table) => [unique('orders_organization_reference_unique').on(table.organizationId, table.reference)]
)

export const orderLines = pgTable(
  'order_lines',
  {
    orderId: uuid('order_id').notNull(),
    // The line's place on the order, from 0
    position: integer().notNull(),
    sku: text().notNull(),
    quantity: integer().notNull(),
    unitPriceCents: integer('unit_price_cents').notNull()
  },
  (table) => [
    primaryKey({ name: 'order_lines_pkey', columns: [table.orderId, table.sku] }),
    foreignKey({ name: 'order_lines_order_id_fkey', columns: [table.orderId], foreignColumns: [orders.id] }).onDelete(
      'cascade'
    )
  ]
)
