import { Result } from 'better-result'
import { and, eq } from 'drizzle-orm'
import type { OrderRepository } from '../application/ports'
import { OrderConflict, OrderNotFound, OrderReferenceTaken, type DraftOrder } from '../domain/order'
import { toOrder, toRows } from './order-mapper'
import { asDbError, isUniqueViolation, query, type DbError, type DbFailure } from '@/shared/db/query'
import { orderLines, orders } from '@/shared/db/schema/order'
import { withTransaction, type Conn } from '@/shared/db/transaction'

// The name of the unique (organization_id, reference), from the schema
const REFERENCE_UNIQUE = 'orders_organization_reference_unique'

// The one way insert is expected to fail. Any other violation is a bug, so it becomes a DbError.
const insertError =
  ({ reference }: DraftOrder) =>
  (error: DbFailure): OrderReferenceTaken | DbError =>
    isUniqueViolation(error, REFERENCE_UNIQUE)
      ? new OrderReferenceTaken({ reference, message: `An order with reference ${reference} already exists` })
      : asDbError(error)

// For a call that expects no violation
const run = <T>(op: string, call: () => Promise<T>) => query(op, call).then(Result.mapError(asDbError))

const withLines = { lines: { orderBy: { position: 'asc' } } } as const

export const makeOrderRepo = (conn: Conn): OrderRepository => ({
  findById: (organizationId, id) =>
    Result.gen(async function* () {
      const row = yield* Result.await(
        run('orders.findById', () => conn.query.orders.findFirst({ where: { id, organizationId }, with: withLines }))
      )
      if (row === undefined) {
        return Result.err(new OrderNotFound({ orderId: id, message: `Order ${id} not found` }))
      }
      return toOrder(row)
    }),

  listByOrganization: (organizationId) =>
    Result.gen(async function* () {
      const rows = yield* Result.await(
        run('orders.listByOrganization', () =>
          conn.query.orders.findMany({
            where: { organizationId },
            orderBy: { createdAt: 'asc', id: 'asc' },
            with: withLines
          })
        )
      )
      return Result.all(rows.map(toOrder))
    }),

  // An order is one aggregate in two tables, so its row and its lines are written together or not at all.
  insert: (order) =>
    withTransaction(conn)((tx) =>
      Result.gen(async function* () {
        const rows = toRows(order)
        yield* Result.await(
          query('orders.insert', () => tx.insert(orders).values(rows.order)).then(Result.mapError(insertError(order)))
        )
        if (rows.lines.length > 0) {
          yield* Result.await(run('orders.insertLines', () => tx.insert(orderLines).values(rows.lines)))
        }
        return Result.ok()
      })
    ),

  update: (order) =>
    withTransaction(conn)((tx) =>
      Result.gen(async function* () {
        const rows = toRows(order)
        // The WHERE is the concurrency check: it matches only the version this order was loaded at.
        // Two saves of the same version cannot both match, because the first one's row lock makes the second wait and recheck.
        const matched = yield* Result.await(
          run('orders.update', () =>
            tx
              .update(orders)
              .set({ ...rows.order, version: order.version + 1 })
              .where(
                and(
                  eq(orders.id, order.id),
                  eq(orders.organizationId, order.organizationId),
                  eq(orders.version, order.version)
                )
              )
              .returning({ id: orders.id })
          )
        )
        if (matched.length === 0) {
          return Result.err(
            new OrderConflict({
              orderId: order.id,
              message: `Order ${order.id} was changed by someone else. Reload it.`
            })
          )
        }

        yield* Result.await(
          run('orders.clearLines', () => tx.delete(orderLines).where(eq(orderLines.orderId, order.id)))
        )
        if (rows.lines.length > 0) {
          yield* Result.await(run('orders.insertLines', () => tx.insert(orderLines).values(rows.lines)))
        }
        return Result.ok()
      })
    )
})
