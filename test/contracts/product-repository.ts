import { describe, expect, it } from 'vitest'
import { ACME, GADGET, GLOBEX, LATER, WIDGET, aGadget, aProduct, testUuid } from '../builders'
import type { ProductRepository } from '@/modules/catalog/application/ports'
import { changePrice, type Product } from '@/modules/catalog/domain/product'
import { ProductId } from '@/modules/catalog/domain/values'
import { expectErr, expectOk } from '@/shared/result/testing'
import { Money, Sku } from '@/shared/values'

// The rules every ProductRepository follows. The in-memory fake and the Drizzle repository both run these tests.

// Builds a repository that holds exactly the seed products
export type MakeProductRepository = (seed: readonly Product[]) => Promise<ProductRepository>

const productId = (n: number) => ProductId.parse(testUuid(n))

export const productRepositoryContract = (make: MakeProductRepository) => {
  const acmeWidget = aProduct({ id: productId(1) })
  const acmeGadget = aGadget({ id: productId(2) })
  // The same sku as Acme's widget, at another price
  const globexWidget = aProduct({ id: productId(3), organizationId: GLOBEX, price: Money.parse(777) })

  describe('listByOrganization', () => {
    it("returns the organization's products by sku, and none of another organization", async () => {
      const repo = await make([acmeWidget, acmeGadget, globexWidget])

      expect(expectOk(await repo.listByOrganization(ACME))).toEqual([acmeGadget, acmeWidget])
    })

    it('sorts skus by character code, so a dash comes before a digit and a digit before a letter', async () => {
      const skus = ['AB', 'A1', 'A-B', 'A-1'].map((sku, n) => aProduct({ id: productId(10 + n), sku: Sku.parse(sku) }))
      const repo = await make(skus)

      const listed = expectOk(await repo.listByOrganization(ACME))

      expect(listed.map((product) => product.sku)).toEqual(['A-1', 'A-B', 'A1', 'AB'])
    })

    it('returns an empty list for an organization without products', async () => {
      const repo = await make([acmeWidget])

      expect(expectOk(await repo.listByOrganization(GLOBEX))).toEqual([])
    })
  })

  describe('findById', () => {
    it('returns a product of the organization', async () => {
      const repo = await make([acmeWidget, acmeGadget])

      expect(expectOk(await repo.findById(ACME, acmeGadget.id))).toEqual(acmeGadget)
    })

    it('returns ProductNotFound for an id that does not exist', async () => {
      const repo = await make([acmeWidget])

      const error = expectErr(await repo.findById(ACME, productId(99)), 'ProductNotFound')

      expect(error.productId).toBe(productId(99))
    })

    it("returns ProductNotFound for another organization's product, the same as a missing one", async () => {
      const repo = await make([globexWidget])

      expectErr(await repo.findById(ACME, globexWidget.id), 'ProductNotFound')
    })
  })

  describe('findBySku', () => {
    it("returns the organization's own product for a sku that two organizations use", async () => {
      const repo = await make([acmeWidget, globexWidget])

      expect(expectOk(await repo.findBySku(ACME, WIDGET))).toEqual(acmeWidget)
      expect(expectOk(await repo.findBySku(GLOBEX, WIDGET))).toEqual(globexWidget)
    })

    it('returns SkuNotInCatalog for a sku only another organization sells', async () => {
      const repo = await make([acmeGadget])

      const error = expectErr(await repo.findBySku(GLOBEX, GADGET), 'SkuNotInCatalog')

      expect(error.sku).toBe(GADGET)
    })

    it('returns SkuNotInCatalog for a sku nobody sells', async () => {
      const repo = await make([acmeWidget])

      expectErr(await repo.findBySku(ACME, Sku.parse('NO-SUCH-THING')), 'SkuNotInCatalog')
    })
  })

  describe('insert', () => {
    it('stores a new product', async () => {
      const repo = await make([])

      expectOk(await repo.insert(acmeWidget))

      expect(expectOk(await repo.findById(ACME, acmeWidget.id))).toEqual(acmeWidget)
    })

    it('returns SkuTaken when the organization already has that sku, and stores nothing', async () => {
      const repo = await make([acmeWidget])
      const duplicate = aProduct({ id: productId(10), name: 'Another widget' })

      const error = expectErr(await repo.insert(duplicate), 'SkuTaken')

      expect(error.sku).toBe(WIDGET)
      expect(expectOk(await repo.listByOrganization(ACME))).toEqual([acmeWidget])
    })

    it('stores the same sku for another organization', async () => {
      const repo = await make([globexWidget])

      expectOk(await repo.insert(acmeWidget))
    })
  })

  describe('update', () => {
    it("stores the product's new price", async () => {
      const repo = await make([acmeWidget, globexWidget])
      const repriced = changePrice(acmeWidget, Money.parse(1500), LATER)

      expectOk(await repo.update(repriced))

      expect(expectOk(await repo.findById(ACME, acmeWidget.id))).toEqual(repriced)
      expect(expectOk(await repo.findById(GLOBEX, globexWidget.id))).toEqual(globexWidget)
    })

    it('says ProductNotFound for a product that is not stored, and does not create it', async () => {
      const repo = await make([])

      expectErr(await repo.update(acmeWidget), 'ProductNotFound')

      expectErr(await repo.findById(ACME, acmeWidget.id), 'ProductNotFound')
    })

    it("does not change another organization's product, even with its id", async () => {
      const repo = await make([globexWidget])
      const forged = aProduct({ id: globexWidget.id, price: Money.parse(1) })

      expectErr(await repo.update(forged), 'ProductNotFound')

      expect(expectOk(await repo.findById(GLOBEX, globexWidget.id))).toEqual(globexWidget)
    })
  })
}
