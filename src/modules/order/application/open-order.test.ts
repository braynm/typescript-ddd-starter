import { Result } from 'better-result'
import { describe, expect, it } from 'vitest'
import { OrderId, OrderReference } from '../domain/values'
import { openOrder } from './open-order'
import { DbError } from '@/shared/db/query'
import { expectErr, expectOk } from '@/shared/result/testing'
import { ACME, GLOBEX, GRACE, GRACE_AT_ACME, LATER, aDraftOrder, testUuid } from '../../../../test/builders'
import { makeFakeOrderRepo } from '../../../../test/fakes'

const NEW_ID = OrderId.parse(testUuid(7))
const clock = { now: () => LATER }
const ids = { next: () => NEW_ID }
const input = { reference: OrderReference.parse('PO-2002') }

describe('openOrder', () => {
  it("opens an empty draft for the caller's organization, recording who opened it and when", async () => {
    const orders = makeFakeOrderRepo()

    const opened = expectOk(await openOrder({ orders, clock, ids })(GRACE_AT_ACME, input))

    expect(opened).toEqual({
      id: NEW_ID,
      organizationId: ACME,
      reference: 'PO-2002',
      status: 'draft',
      lines: [],
      createdBy: GRACE,
      createdAt: LATER,
      updatedAt: LATER,
      version: 0
    })
    expect(expectOk(await orders.findById(ACME, NEW_ID))).toEqual(opened)
  })

  it('returns OrderReferenceTaken when the organization already has that reference, and opens nothing', async () => {
    const existing = aDraftOrder({ reference: 'PO-2002' })
    const orders = makeFakeOrderRepo([existing])

    const error = expectErr(await openOrder({ orders, clock, ids })(GRACE_AT_ACME, input), 'OrderReferenceTaken')

    expect(error.reference).toBe('PO-2002')
    expect(expectOk(await orders.listByOrganization(ACME))).toEqual([existing])
  })

  it('opens an order with a reference that only another organization uses', async () => {
    const orders = makeFakeOrderRepo([aDraftOrder({ organizationId: GLOBEX, reference: 'PO-2002' })])

    expectOk(await openOrder({ orders, clock, ids })(GRACE_AT_ACME, input))
  })

  it("passes on the repository's DbError when inserting fails", async () => {
    const down = new DbError({ cause: new Error('connection refused'), message: 'insert failed: connection refused' })
    const orders = { ...makeFakeOrderRepo(), insert: () => Promise.resolve(Result.err(down)) }

    const result = await openOrder({ orders, clock, ids })(GRACE_AT_ACME, input)

    expect(expectErr(result, 'DbError')).toBe(down)
    // pnpm typecheck verifies this line: a new order can't be missing
    // @ts-expect-error OrderNotFound is not one of openOrder's errors
    expect(() => expectErr(result, 'OrderNotFound')).toThrow()
  })
})
