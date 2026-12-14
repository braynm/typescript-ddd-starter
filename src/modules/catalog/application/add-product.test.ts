import { Result } from 'better-result'
import { describe, expect, it } from 'vitest'
import { ProductId, ProductName } from '../domain/values'
import { addProduct } from './add-product'
import { DbError } from '@/shared/db/query'
import { expectErr, expectOk } from '@/shared/result/testing'
import {
  ACME,
  GADGET,
  GADGET_PRICE,
  GLOBEX,
  GRACE,
  GRACE_AT_ACME,
  LATER,
  aGadget,
  testUuid
} from '../../../../test/builders'
import { makeFakeProductRepo } from '../../../../test/fakes'

const NEW_ID = ProductId.parse(testUuid(7))
const clock = { now: () => LATER }
const ids = { next: () => NEW_ID }
const input = { sku: GADGET, name: ProductName.parse('Gadget'), price: GADGET_PRICE }

describe('addProduct', () => {
  it("adds the product to the caller's organization's catalog, recording who added it and when", async () => {
    const products = makeFakeProductRepo()

    const added = expectOk(await addProduct({ products, clock, ids })(GRACE_AT_ACME, input))

    expect(added).toEqual({
      id: NEW_ID,
      organizationId: ACME,
      sku: 'GADGET-2',
      name: 'Gadget',
      price: 99,
      createdBy: GRACE,
      createdAt: LATER,
      updatedAt: LATER
    })
    expect(expectOk(await products.findById(ACME, NEW_ID))).toEqual(added)
  })

  it('returns SkuTaken when the organization already sells that sku, and adds nothing', async () => {
    const existing = aGadget()
    const products = makeFakeProductRepo([existing])

    const error = expectErr(await addProduct({ products, clock, ids })(GRACE_AT_ACME, input), 'SkuTaken')

    expect(error.sku).toBe(GADGET)
    expect(expectOk(await products.listByOrganization(ACME))).toEqual([existing])
  })

  it('adds a sku that only another organization sells', async () => {
    const products = makeFakeProductRepo([aGadget({ organizationId: GLOBEX })])

    expectOk(await addProduct({ products, clock, ids })(GRACE_AT_ACME, input))
  })

  it("passes on the repository's DbError when inserting fails", async () => {
    const down = new DbError({ cause: new Error('connection refused'), message: 'insert failed: connection refused' })
    const products = { ...makeFakeProductRepo(), insert: () => Promise.resolve(Result.err(down)) }

    const result = await addProduct({ products, clock, ids })(GRACE_AT_ACME, input)

    expect(expectErr(result, 'DbError')).toBe(down)
    // pnpm typecheck verifies this line: a new product can't be missing
    // @ts-expect-error ProductNotFound is not one of addProduct's errors
    expect(() => expectErr(result, 'ProductNotFound')).toThrow()
  })
})
