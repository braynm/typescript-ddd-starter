import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ACME, ADA, ADA_AT_ACME, GADGET, WIDGET, WIDGET_PRICE } from '../test/builders'
import { makeTestDb } from '../test/db/test-db'
import { TEST_AUDIENCE, TEST_ISSUER, TEST_SECRET, bearer } from '../test/tokens'
import { createContainer } from './container'
import { makeUseCases } from './use-cases'
import { ProductName } from '@/modules/catalog/domain/values'
import { OrderReference, Quantity } from '@/modules/order/domain/values'
import { expectErr, expectOk } from '@/shared/result/testing'

let url: string
// A no-op until beforeAll succeeds, so a failed beforeAll reports its own error, not one from afterAll
let close = (): Promise<void> => Promise.resolve()

beforeAll(async () => {
  const testDb = await makeTestDb()
  url = testDb.url
  close = testDb.close
})

afterAll(async () => {
  await close()
})

// LOG_LEVEL error keeps expected warnings, such as the failed health check after stop(), out of the test output
const containerOn = (databaseUrl: string) =>
  createContainer({
    PORT: 3000,
    DATABASE_URL: databaseUrl,
    DATABASE_POOL_MAX: 4,
    LOG_LEVEL: 'error',
    JWT_SECRET: TEST_SECRET,
    JWT_ISSUER: TEST_ISSUER,
    JWT_AUDIENCE: TEST_AUDIENCE,
    JWT_MAX_AGE_SECONDS: 86_400
  })

describe('createContainer against Postgres', () => {
  it('reports the database healthy, and stop() closes the pool', async () => {
    const container = containerOn(url)

    expect(await container.health()).toEqual({ ok: true })
    expect(await container.stop()).toEqual([])
    // The pool is closed, so the database check now fails
    expect(await container.health()).toEqual({ ok: false, failed: ['database'] })
  })

  it('hands out the Drizzle repositories, a real clock and real ids, for the use cases to run on', async () => {
    // Two containers share nothing but the database, so what one writes, the other reads only from Postgres
    const writer = containerOn(url)
    const reader = containerOn(url)

    try {
      const { orders } = makeUseCases(writer.deps)
      const opened = expectOk(await orders.openOrder(ADA_AT_ACME, { reference: OrderReference.parse('PO-7') }))

      expect(expectOk(await makeUseCases(reader.deps).orders.getOrder(ADA_AT_ACME, opened.id))).toEqual(opened)
      expect(opened.id).toMatch(/^[0-9a-f-]{36}$/)
    } finally {
      await Promise.all([writer.stop(), reader.stop()])
    }
  })

  it("prices an order line from the catalog module's table", async () => {
    const { deps, stop } = containerOn(url)
    const useCases = makeUseCases(deps)

    try {
      expectOk(
        await useCases.catalog.addProduct(ADA_AT_ACME, {
          sku: WIDGET,
          name: ProductName.parse('Widget'),
          price: WIDGET_PRICE
        })
      )
      const order = expectOk(await useCases.orders.openOrder(ADA_AT_ACME, { reference: OrderReference.parse('PO-8') }))
      const line = { sku: WIDGET, quantity: Quantity.parse(2) }

      const withLine = expectOk(await useCases.orders.addOrderLine(ADA_AT_ACME, order.id, line))
      const unknown = await useCases.orders.addOrderLine(ADA_AT_ACME, order.id, { ...line, sku: GADGET })

      expect(withLine.lines).toEqual([{ ...line, unitPrice: WIDGET_PRICE }])
      expect(expectErr(unknown, 'UnknownSku').sku).toBe(GADGET)
    } finally {
      await stop()
    }
  })

  it("loads the Principal from a token signed with the config's secret", async () => {
    const container = containerOn(url)
    // The container's clock is the real one, so the token is issued now
    const now = new Date()

    try {
      expect(expectOk(await container.loadPrincipal(await bearer(now)))).toEqual({ userId: ADA, organizationId: ACME })

      const forged = await bearer(now, { secret: 'another-secret-that-is-also-long-enough' })
      expectErr(await container.loadPrincipal(forged), 'Unauthenticated')
    } finally {
      await container.stop()
    }
  })
})
