import { Result } from 'better-result'
import { describe, expect, it } from 'vitest'
import { Quantity } from '../domain/values'
import { addOrderLine } from './add-order-line'
import type { ProductPrices } from './ports'
import { DbError } from '@/shared/db/query'
import { expectErr, expectOk } from '@/shared/result/testing'
import { Money, Sku } from '@/shared/values'
import {
  ACME,
  GADGET,
  GADGET_PRICE,
  GLOBEX,
  GRACE_AT_ACME,
  LATER,
  ORDER_ID,
  OTHER_ORDER_ID,
  WIDGET,
  WIDGET_PRICE,
  aCancelledOrder,
  aDraftOrder,
  aDraftWithLines,
  aLine,
  aPlacedOrder
} from '../../../../test/builders'
import { makeFakeOrderRepo, makeFakeProductPrices } from '../../../../test/fakes'

const clock = { now: () => LATER }
const prices = makeFakeProductPrices(
  new Map([
    [WIDGET, WIDGET_PRICE],
    [GADGET, GADGET_PRICE]
  ])
)
const threeGadgets = { sku: GADGET, quantity: Quantity.parse(3) }

describe('addOrderLine', () => {
  it("adds the line at the catalog's price, saves the order as the next version, and returns what is now stored", async () => {
    const draft = aDraftWithLines()
    const orders = makeFakeOrderRepo([draft])

    const changed = expectOk(await addOrderLine({ orders, prices, clock })(GRACE_AT_ACME, ORDER_ID, threeGadgets))

    expect(changed).toEqual({
      ...draft,
      lines: [aLine(), { sku: GADGET, quantity: 3, unitPrice: GADGET_PRICE }],
      updatedAt: LATER,
      version: 1
    })
    expect(expectOk(await orders.findById(ACME, ORDER_ID))).toEqual(changed)
  })

  it('keeps the price a line was added at when the catalog changes its price afterwards', async () => {
    const orders = makeFakeOrderRepo([aDraftOrder()])
    const current = new Map([[GADGET, GADGET_PRICE]])
    const livePrices = makeFakeProductPrices(current)
    await addOrderLine({ orders, prices: livePrices, clock })(GRACE_AT_ACME, ORDER_ID, threeGadgets)

    current.set(GADGET, Money.parse(5000))

    expect(expectOk(await orders.findById(ACME, ORDER_ID)).lines).toEqual([
      { sku: GADGET, quantity: 3, unitPrice: GADGET_PRICE }
    ])
  })

  it("asks for the price in the caller's organization", async () => {
    const orders = makeFakeOrderRepo([aDraftOrder()])
    const asked: unknown[] = []
    const recording: ProductPrices = {
      priceOf: (organizationId, sku) => {
        asked.push([organizationId, sku])
        return prices.priceOf(organizationId, sku)
      }
    }

    await addOrderLine({ orders, prices: recording, clock })(GRACE_AT_ACME, ORDER_ID, threeGadgets)

    expect(asked).toEqual([[ACME, GADGET]])
  })

  it('returns UnknownSku for a sku the catalog does not have, and leaves the order unchanged', async () => {
    const draft = aDraftOrder()
    const orders = makeFakeOrderRepo([draft])
    const unknown = { sku: Sku.parse('NO-SUCH-THING'), quantity: Quantity.parse(1) }

    const error = expectErr(
      await addOrderLine({ orders, prices, clock })(GRACE_AT_ACME, ORDER_ID, unknown),
      'UnknownSku'
    )

    expect(error.sku).toBe('NO-SUCH-THING')
    expect(expectOk(await orders.findById(ACME, ORDER_ID))).toEqual(draft)
  })

  it('returns OrderNotFound for an id that does not exist', async () => {
    const orders = makeFakeOrderRepo([aDraftOrder()])

    const error = expectErr(
      await addOrderLine({ orders, prices, clock })(GRACE_AT_ACME, OTHER_ORDER_ID, threeGadgets),
      'OrderNotFound'
    )

    expect(error.orderId).toBe(OTHER_ORDER_ID)
  })

  it("returns OrderNotFound for another organization's order, and leaves it unchanged", async () => {
    const globexDraft = aDraftOrder({ organizationId: GLOBEX })
    const orders = makeFakeOrderRepo([globexDraft])

    expectErr(await addOrderLine({ orders, prices, clock })(GRACE_AT_ACME, ORDER_ID, threeGadgets), 'OrderNotFound')

    expect(expectOk(await orders.findById(GLOBEX, ORDER_ID))).toEqual(globexDraft)
  })

  it.each([
    ['placed', aPlacedOrder()],
    ['cancelled', aCancelledOrder()]
  ] as const)('returns OrderNotDraft for a %s order, before it asks for any price', async (status, order) => {
    const orders = makeFakeOrderRepo([order])
    const neverAsked: ProductPrices = {
      priceOf: () => {
        throw new Error('asked for a price')
      }
    }

    const error = expectErr(
      await addOrderLine({ orders, prices: neverAsked, clock })(GRACE_AT_ACME, ORDER_ID, threeGadgets),
      'OrderNotDraft'
    )

    expect(error.status).toBe(status)
    expect(expectOk(await orders.findById(ACME, ORDER_ID))).toEqual(order)
  })

  it('returns SkuAlreadyOnOrder for a sku the order already has, and leaves it unchanged', async () => {
    const draft = aDraftWithLines([aLine({ sku: GADGET })])
    const orders = makeFakeOrderRepo([draft])

    expectErr(await addOrderLine({ orders, prices, clock })(GRACE_AT_ACME, ORDER_ID, threeGadgets), 'SkuAlreadyOnOrder')

    expect(expectOk(await orders.findById(ACME, ORDER_ID))).toEqual(draft)
  })

  it('returns OrderConflict when someone else saves the order between the load and the save', async () => {
    const draft = aDraftOrder()
    const repo = makeFakeOrderRepo([draft])
    // Another request adds its own line right after this one loads the order
    const orders = {
      ...repo,
      findById: async (...args: Parameters<typeof repo.findById>) => {
        const found = await repo.findById(...args)
        expectOk(await repo.update({ ...draft, lines: [aLine()] }))
        return found
      }
    }

    expectErr(await addOrderLine({ orders, prices, clock })(GRACE_AT_ACME, ORDER_ID, threeGadgets), 'OrderConflict')

    expect(expectOk(await repo.findById(ACME, ORDER_ID)).lines).toEqual([aLine()])
  })

  it('passes on a DbError from the price lookup or from the save, unchanged', async () => {
    const down = new DbError({ cause: new Error('connection refused'), message: 'failed: connection refused' })
    const failing = () => Promise.resolve(Result.err(down))
    const orders = makeFakeOrderRepo([aDraftOrder()])

    const noPrice = await addOrderLine({ orders, prices: { priceOf: failing }, clock })(
      GRACE_AT_ACME,
      ORDER_ID,
      threeGadgets
    )
    const noSave = await addOrderLine({ orders: { ...orders, update: failing }, prices, clock })(
      GRACE_AT_ACME,
      ORDER_ID,
      threeGadgets
    )

    expect(expectErr(noPrice, 'DbError')).toBe(down)
    expect(expectErr(noSave, 'DbError')).toBe(down)
    // pnpm typecheck verifies this line: only insert can find the reference taken
    // @ts-expect-error OrderReferenceTaken is not one of addOrderLine's errors
    expect(() => expectErr(noSave, 'OrderReferenceTaken')).toThrow()
  })
})
