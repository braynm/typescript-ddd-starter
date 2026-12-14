import { integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'

export const products = pgTable(
  'products',
  {
    id: uuid().primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    sku: text().notNull(),
    name: text().notNull(),
    priceCents: integer('price_cents').notNull(),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull()
  },
  (table) => [unique('products_organization_sku_unique').on(table.organizationId, table.sku)]
)
