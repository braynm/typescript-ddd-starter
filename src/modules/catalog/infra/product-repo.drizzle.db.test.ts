import { afterAll, beforeAll, describe } from 'vitest'
import { toRow } from './product-mapper'
import { makeProductRepo } from './product-repo.drizzle'
import type { Db } from '@/shared/db/client'
import { products } from '@/shared/db/schema/catalog'
import { productRepositoryContract, type MakeProductRepository } from '../../../../test/contracts/product-repository'
import { makeTestDb } from '../../../../test/db/test-db'

let db: Db
// A no-op until beforeAll succeeds, so a failed beforeAll reports its own error, not one from afterAll
let close = (): Promise<void> => Promise.resolve()

beforeAll(async () => {
  const testDb = await makeTestDb()
  db = testDb.db
  close = testDb.close
})

afterAll(() => close())

// Each test starts from exactly its seed products, written straight to the table
const make: MakeProductRepository = async (seed) => {
  await db.delete(products)
  if (seed.length > 0) await db.insert(products).values(seed.map(toRow))
  return makeProductRepo(db)
}

describe('makeProductRepo', () => {
  productRepositoryContract(make)
})
