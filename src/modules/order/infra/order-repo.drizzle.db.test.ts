import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { toRows } from './order-mapper'
import { makeOrderRepo } from './order-repo.drizzle'
import type { Db } from '@/shared/db/client'
import { orderLines, orders } from '@/shared/db/schema/order'
import { orderRepositoryContract, type MakeOrderRepository } from '../../../../test/contracts/order-repository'
import { makeTestDb } from '../../../../test/db/test-db'
import { expectErr, expectOk } from '@/shared/result/testing'
import { ACME, LATER, OTHER_ORDER_ID, aDraftOrder, aDraftWithLines, aLine } from '../../../../test/builders'

let db: Db
// A no-op until beforeAll succeeds, so a failed beforeAll reports its own error, not one from afterAll
let close = (): Promise<void> => Promise.resolve()

beforeAll(async () => {
  const testDb = await makeTestDb()
  db = testDb.db
  close = testDb.close
})

afterAll(() => close())

// Each test starts from exactly its seed orders, written straight to the tables
const make: MakeOrderRepository = async (seed) => {
  await db.delete(orders)
  for (const rows of seed.map(toRows)) {
    await db.insert(orders).values(rows.order)
    if (rows.lines.length > 0) await db.insert(orderLines).values(rows.lines)
  }
  return makeOrderRepo(db)
}

describe('makeOrderRepo', () => {
  orderRepositoryContract(make)

  // Only Postgres can fail halfway through a save, so these two are tested here and not in the contract.
  // The domain never builds an order with one sku on two lines. Here it stands in for any failure
  // after the first statement: the second line breaks the primary key of order_lines.
  const twice = [aLine(), aLine()]

  it('changes nothing when saving the lines fails: not the order row, not its version, not its old lines', async () => {
    const stored = aDraftWithLines()
    const repo = await make([stored])

    expectErr(await repo.update({ ...stored, lines: twice, updatedAt: LATER }), 'DbError')

    expect(expectOk(await repo.findById(ACME, stored.id))).toEqual(stored)
  })

  it('stores no order row when inserting its lines fails', async () => {
    const repo = await make([])
    const order = { ...aDraftOrder({ id: OTHER_ORDER_ID }), lines: twice }

    expectErr(await repo.insert(order), 'DbError')

    expectErr(await repo.findById(ACME, order.id), 'OrderNotFound')
  })
})
