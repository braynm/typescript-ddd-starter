import { describe, expect, it } from 'vitest'
import {
  ACME,
  GADGET,
  GLOBEX,
  LATER,
  MUCH_LATER,
  aCancelledOrder,
  aDraftOrder,
  aDraftWithLines,
  aLine,
  aPlacedOrder,
  testUuid
} from '../builders'
import type { OrderRepository } from '@/modules/order/application/ports'
import { addLine, cancel, place, type Order } from '@/modules/order/domain/order'
import { OrderId, Quantity } from '@/modules/order/domain/values'
import { expectErr, expectOk } from '@/shared/result/testing'
import { Money, Sku } from '@/shared/values'

// The rules every OrderRepository follows. The in-memory fake runs these tests in test/fakes.test.ts,
// and the Drizzle repository runs the same ones against Postgres, so the two behave the same.

// Builds a repository that holds exactly the seed orders
export type MakeOrderRepository = (seed: readonly Order[]) => Promise<OrderRepository>

const orderId = (n: number) => OrderId.parse(testUuid(n))
const stored = <O extends Order>(order: O): O => ({ ...order, version: order.version + 1 })

export const orderRepositoryContract = (make: MakeOrderRepository) => {
  const acmeDraft = aDraftWithLines([aLine()], { id: orderId(1), reference: 'PO-1' })
  const acmePlaced = aPlacedOrder({ id: orderId(2), reference: 'PO-2' })
  const acmeCancelled = aCancelledOrder({ id: orderId(3), reference: 'PO-3' })
  const globexDraft = aDraftOrder({ id: orderId(4), organizationId: GLOBEX, reference: 'PO-1' })

  describe('listByOrganization', () => {
    it("returns the organization's orders in every state, and none of another organization", async () => {
      const repo = await make([acmeDraft, acmePlaced, acmeCancelled, globexDraft])

      const orders = expectOk(await repo.listByOrganization(ACME))

      expect(orders).toEqual([acmeDraft, acmePlaced, acmeCancelled])
    })

    it('returns an empty list for an organization without orders', async () => {
      const repo = await make([acmeDraft])

      expect(expectOk(await repo.listByOrganization(GLOBEX))).toEqual([])
    })
  })

  describe('findById', () => {
    it('returns an order of the organization, in the state it was stored', async () => {
      const repo = await make([acmeDraft, acmePlaced, acmeCancelled])

      expect(expectOk(await repo.findById(ACME, acmeDraft.id))).toEqual(acmeDraft)
      expect(expectOk(await repo.findById(ACME, acmePlaced.id))).toEqual(acmePlaced)
      expect(expectOk(await repo.findById(ACME, acmeCancelled.id))).toEqual(acmeCancelled)
    })

    it('returns the lines in the order they were added, not sorted by sku', async () => {
      const lines = ['ZEBRA', 'APPLE', 'MANGO'].map((sku) => aLine({ sku: Sku.parse(sku) }))
      const repo = await make([aDraftWithLines(lines)])

      const order = expectOk(await repo.findById(ACME, aDraftOrder().id))

      expect(order.lines.map((line) => line.sku)).toEqual(['ZEBRA', 'APPLE', 'MANGO'])
    })

    it('returns OrderNotFound for an id that does not exist', async () => {
      const repo = await make([acmeDraft])

      const error = expectErr(await repo.findById(ACME, orderId(99)), 'OrderNotFound')

      expect(error.orderId).toBe(orderId(99))
    })

    it("returns OrderNotFound for another organization's order, the same as a missing one", async () => {
      const repo = await make([globexDraft])

      const error = expectErr(await repo.findById(ACME, globexDraft.id), 'OrderNotFound')

      expect(error.orderId).toBe(globexDraft.id)
    })
  })

  describe('insert', () => {
    it('stores a new draft', async () => {
      const repo = await make([])

      expectOk(await repo.insert(acmeDraft))

      expect(expectOk(await repo.findById(ACME, acmeDraft.id))).toEqual(acmeDraft)
    })

    it('returns OrderReferenceTaken when the organization already has that reference, and stores nothing', async () => {
      const repo = await make([acmeCancelled])
      const duplicate = aDraftOrder({ id: orderId(10), reference: acmeCancelled.reference })

      const error = expectErr(await repo.insert(duplicate), 'OrderReferenceTaken')

      expect(error.reference).toBe(acmeCancelled.reference)
      expectErr(await repo.findById(ACME, duplicate.id), 'OrderNotFound')
    })

    it('stores the same reference for another organization', async () => {
      const repo = await make([globexDraft])

      expectOk(await repo.insert(aDraftOrder({ id: orderId(10), reference: globexDraft.reference })))
    })
  })

  describe('update', () => {
    it("stores the order's new state and lines, as the next version", async () => {
      const repo = await make([acmeDraft])
      const gadgets = aLine({ sku: GADGET, quantity: Quantity.parse(5), unitPrice: Money.parse(99) })
      const placed = place(addLine(acmeDraft, gadgets, LATER).unwrap(), LATER).unwrap()

      expectOk(await repo.update(placed))

      expect(expectOk(await repo.findById(ACME, acmeDraft.id))).toEqual(stored(placed))
    })

    it('stores a second change made on the version the first one produced', async () => {
      const repo = await make([acmeDraft])
      const placed = place(acmeDraft, LATER).unwrap()
      expectOk(await repo.update(placed))

      const cancelled = cancel(stored(placed), MUCH_LATER)
      expectOk(await repo.update(cancelled))

      expect(expectOk(await repo.findById(ACME, acmeDraft.id))).toEqual(stored(cancelled))
    })

    it('returns OrderConflict for a change made on a version that is no longer stored, and changes nothing', async () => {
      const repo = await make([acmeDraft])
      // Two requests load the same draft. The first one saves.
      const first = addLine(acmeDraft, aLine({ sku: GADGET }), LATER).unwrap()
      expectOk(await repo.update(first))

      const second = place(acmeDraft, MUCH_LATER).unwrap()
      const error = expectErr(await repo.update(second), 'OrderConflict')

      expect(error.orderId).toBe(acmeDraft.id)
      expect(expectOk(await repo.findById(ACME, acmeDraft.id))).toEqual(stored(first))
    })

    it('returns OrderConflict for an order that is not stored, and does not create it', async () => {
      const repo = await make([])

      expectErr(await repo.update(acmeDraft), 'OrderConflict')

      expectErr(await repo.findById(ACME, acmeDraft.id), 'OrderNotFound')
    })

    it('returns OrderConflict for an order filed under another organization, and leaves the real one unchanged', async () => {
      const repo = await make([globexDraft])
      const forged = place(aDraftWithLines([aLine()], { id: globexDraft.id }), LATER).unwrap()

      expectErr(await repo.update(forged), 'OrderConflict')

      expect(expectOk(await repo.findById(GLOBEX, globexDraft.id))).toEqual(globexDraft)
    })
  })
}
