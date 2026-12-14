import { Result } from 'better-result'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Product } from '../domain/product'
import { ProductId } from '../domain/values'
import { DbError } from '@/shared/db/query'
import { makeTestApp } from '../../../../test/app'
import {
  ADA,
  GLOBEX,
  GRACE,
  NOW,
  OTHER_PRODUCT_ID,
  PRODUCT_ID,
  aGadget,
  aProduct,
  testUuid
} from '../../../../test/builders'
import { makeFakeProductRepo } from '../../../../test/fakes'
import { bearer } from '../../../../test/tokens'

const GLOBEX_PRODUCT_ID = ProductId.parse(testUuid(50))

// Acme sells widgets and gadgets. Globex sells widgets too, at its own price.
const globexWidget = aProduct({ id: GLOBEX_PRODUCT_ID, organizationId: GLOBEX })

const setup = (products: readonly Product[] = [aProduct(), aGadget(), globexWidget]) =>
  makeTestApp({ products: makeFakeProductRepo(products) })

const PRODUCTS = '/api/products'
const now = NOW.toISOString()

// aProduct() and aGadget() as the API shows them
const WIDGET = {
  id: PRODUCT_ID,
  sku: 'WIDGET-1',
  name: 'Widget',
  priceCents: 1250,
  createdBy: ADA,
  createdAt: now,
  updatedAt: now
}
const GADGET = { ...WIDGET, id: OTHER_PRODUCT_ID, sku: 'GADGET-2', name: 'Gadget', priceCents: 99 }

type Body = { data: Record<string, unknown>; error: { code: string; message: string; fields: { path: string }[] } }
const body = (res: request.Response) => res.body as Body
const fieldPaths = (res: request.Response) => body(res).error.fields.map((field) => field.path)

describe('the product routes', () => {
  it.each([
    ['get', PRODUCTS],
    ['post', PRODUCTS],
    ['put', `${PRODUCTS}/${PRODUCT_ID}/price`]
  ] as const)('%s %s answers 401 without a token, before it reads the body', async (method, path) => {
    const { app } = setup()

    const res = await request(app)[method](path).set('content-type', 'application/json').send('{"sku":')

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: { code: 'Unauthenticated', message: 'Authentication required' } })
  })

  it('answers a generic 500 when the database fails, and logs why', async () => {
    const { app, lines } = makeTestApp({
      products: {
        ...makeFakeProductRepo(),
        listByOrganization: () =>
          Promise.resolve(Result.err(new DbError({ message: 'products.list failed', cause: new Error('timeout') })))
      }
    })

    const res = await request(app)
      .get(PRODUCTS)
      .set('authorization', await bearer(NOW))

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: { code: 'InternalError', message: 'Internal error' } })
    expect(lines).toMatchObject([
      { msg: 'request.failed', error: 'DbError', message: 'products.list failed' },
      { msg: 'request.completed', status: 500 }
    ])
  })
})

describe('GET /products', () => {
  it("lists the caller's organization's products by sku, and none of another organization", async () => {
    const { app } = setup()

    const res = await request(app)
      .get(PRODUCTS)
      .set('authorization', await bearer(NOW))

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ data: [GADGET, WIDGET] })
  })
})

describe('POST /products', () => {
  it('adds a product and answers 201 with it', async () => {
    const { app } = setup([])

    const res = await request(app)
      .post(PRODUCTS)
      .set('authorization', await bearer(NOW, { sub: GRACE }))
      .send({ sku: 'WIDGET-1', name: '  Widget ', priceCents: 1250 })

    expect(res.status).toBe(201)
    expect(res.body).toEqual({ data: { ...WIDGET, id: testUuid(1), createdBy: GRACE } })
  })

  it('answers 409 when the organization already sells that sku', async () => {
    const { app } = setup()

    const res = await request(app)
      .post(PRODUCTS)
      .set('authorization', await bearer(NOW))
      .send({ sku: 'WIDGET-1', name: 'Another widget', priceCents: 1 })

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ error: { code: 'SkuTaken', message: 'A product with SKU WIDGET-1 already exists' } })
  })

  it('adds a sku that only another organization sells', async () => {
    const { app } = setup([globexWidget])

    const res = await request(app)
      .post(PRODUCTS)
      .set('authorization', await bearer(NOW))
      .send({ sku: 'WIDGET-1', name: 'Widget', priceCents: 1250 })

    expect(res.status).toBe(201)
  })

  it('answers 400 naming every bad field', async () => {
    const { app } = setup()

    const res = await request(app)
      .post(PRODUCTS)
      .set('authorization', await bearer(NOW))
      .send({ sku: 'widget', name: '', priceCents: -5 })

    expect(res.status).toBe(400)
    expect(body(res).error).toMatchObject({ code: 'ValidationError', message: 'Invalid input' })
    expect(fieldPaths(res)).toEqual(['sku', 'name', 'priceCents'])
  })
})

describe('PUT /products/:id/price', () => {
  it('changes the price and answers with the product', async () => {
    const { app } = setup()

    const res = await request(app)
      .put(`${PRODUCTS}/${PRODUCT_ID}/price`)
      .set('authorization', await bearer(NOW))
      .send({ priceCents: 1500 })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ data: { ...WIDGET, priceCents: 1500 } })
  })

  it.each([
    ['a missing product', testUuid(999)],
    ["another organization's product", GLOBEX_PRODUCT_ID]
  ])('answers 404 for %s', async (_label, id) => {
    const { app } = setup()

    const res = await request(app)
      .put(`${PRODUCTS}/${id}/price`)
      .set('authorization', await bearer(NOW))
      .send({ priceCents: 1500 })

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: { code: 'ProductNotFound', message: `Product ${id} not found` } })
  })

  it('answers 400 for a price that is not a whole number of cents', async () => {
    const { app } = setup()

    const res = await request(app)
      .put(`${PRODUCTS}/${PRODUCT_ID}/price`)
      .set('authorization', await bearer(NOW))
      .send({ priceCents: 12.5 })

    expect(res.status).toBe(400)
    expect(fieldPaths(res)).toEqual(['priceCents'])
  })
})
