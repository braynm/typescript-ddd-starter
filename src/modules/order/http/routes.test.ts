import { Result } from 'better-result'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import type { Order } from '../domain/order'
import { OrderId } from '../domain/values'
import { DbError } from '@/shared/db/query'
import { makeTestApp } from '../../../../test/app'
import {
  ADA,
  GLOBEX,
  GRACE,
  LATER,
  MUCH_LATER,
  NOW,
  ORDER_ID,
  OTHER_ORDER_ID,
  OTHER_PRODUCT_ID,
  aCancelledOrder,
  aDraftOrder,
  aDraftWithLines,
  aGadget,
  aPlacedOrder,
  aProduct,
  testUuid
} from '../../../../test/builders'
import { makeFakeOrderRepo, makeFakeProductRepo } from '../../../../test/fakes'
import { bearer } from '../../../../test/tokens'

// Orders opened at the same moment are listed by id, so these two come after ORDER_ID
const PLACED_ID = OrderId.parse('6c1d3b62-7a4f-4d9b-8e82-1f3a5c7b9d24')
const CANCELLED_ID = OrderId.parse('7d2e4c73-8b5a-4eac-9f93-2a4b6d8c0e35')

// Ada's organization, Acme, has a draft with one line. Globex has an order too.
const acmeDraft = aDraftWithLines()
const globexDraft = aDraftOrder({ id: OTHER_ORDER_ID, organizationId: GLOBEX })

// Acme's catalog sells widgets and gadgets. Globex's sells nothing.
const catalog = () => makeFakeProductRepo([aProduct(), aGadget()])

const setup = (orders: readonly Order[] = [acmeDraft, globexDraft]) =>
  makeTestApp({ orders: makeFakeOrderRepo(orders), products: catalog() })

const ORDERS = '/api/orders'
const now = NOW.toISOString()

// acmeDraft as the API shows it
const ACME_DRAFT = {
  id: ORDER_ID,
  reference: 'PO-1001',
  status: 'draft',
  lines: [{ sku: 'WIDGET-1', quantity: 2, unitPriceCents: 1250 }],
  totalCents: 2500,
  placedAt: null,
  cancelledAt: null,
  createdBy: ADA,
  createdAt: now,
  updatedAt: now
}

type Body = { data: Record<string, unknown>; error: { code: string; message: string; fields: { path: string }[] } }
const body = (res: request.Response) => res.body as Body
const fieldPaths = (res: request.Response) => body(res).error.fields.map((field) => field.path)

describe('the order routes', () => {
  it.each([
    ['get', ORDERS],
    ['post', ORDERS],
    ['get', `${ORDERS}/${ORDER_ID}`],
    ['post', `${ORDERS}/${ORDER_ID}/lines`],
    ['post', `${ORDERS}/${ORDER_ID}/place`],
    ['post', `${ORDERS}/${ORDER_ID}/cancel`]
  ] as const)('%s %s answers 401 without a token, before it reads the body', async (method, path) => {
    const { app } = setup()

    const res = await request(app)[method](path).set('content-type', 'application/json').send('{"reference":')

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: { code: 'Unauthenticated', message: 'Authentication required' } })
  })

  it('answers a generic 500 when the database fails, and logs why', async () => {
    const { app, lines } = makeTestApp({
      orders: {
        ...makeFakeOrderRepo(),
        listByOrganization: () =>
          Promise.resolve(Result.err(new DbError({ message: 'orders.list failed', cause: new Error('timeout') })))
      }
    })

    const res = await request(app)
      .get(ORDERS)
      .set('authorization', await bearer(NOW))

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: { code: 'InternalError', message: 'Internal error' } })
    expect(lines).toMatchObject([
      { msg: 'request.failed', error: 'DbError', message: 'orders.list failed' },
      { msg: 'request.completed', status: 500 }
    ])
  })
})

describe('GET /orders', () => {
  it("lists the caller's organization's orders, in every state, and none of another organization", async () => {
    const { app } = setup([
      acmeDraft,
      aPlacedOrder({ id: PLACED_ID, reference: 'PO-2' }),
      aCancelledOrder({ id: CANCELLED_ID, reference: 'PO-3' }),
      globexDraft
    ])

    const res = await request(app)
      .get(ORDERS)
      .set('authorization', await bearer(NOW))

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      data: [
        ACME_DRAFT,
        {
          ...ACME_DRAFT,
          id: PLACED_ID,
          reference: 'PO-2',
          status: 'placed',
          placedAt: LATER.toISOString(),
          updatedAt: LATER.toISOString()
        },
        {
          ...ACME_DRAFT,
          id: CANCELLED_ID,
          reference: 'PO-3',
          status: 'cancelled',
          placedAt: LATER.toISOString(),
          cancelledAt: MUCH_LATER.toISOString(),
          updatedAt: MUCH_LATER.toISOString()
        }
      ]
    })
  })

  it('lists the orders of the organization in the token, whoever the user is', async () => {
    const { app } = setup()

    const res = await request(app)
      .get(ORDERS)
      .set('authorization', await bearer(NOW, { sub: GRACE, claims: { org: GLOBEX } }))

    expect((res.body as { data: { id: string }[] }).data.map((order) => order.id)).toEqual([OTHER_ORDER_ID])
  })
})

describe('GET /orders/:id', () => {
  it('shows one order', async () => {
    const { app } = setup()

    const res = await request(app)
      .get(`${ORDERS}/${ORDER_ID}`)
      .set('authorization', await bearer(NOW))

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ data: ACME_DRAFT })
  })

  it.each([
    ['a missing order', testUuid(999)],
    ["another organization's order", OTHER_ORDER_ID]
  ])('answers 404 for %s', async (_label, id) => {
    const { app } = setup()

    const res = await request(app)
      .get(`${ORDERS}/${id}`)
      .set('authorization', await bearer(NOW))

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: { code: 'OrderNotFound', message: `Order ${id} not found` } })
  })

  it('answers 400 for an id that is not a uuid', async () => {
    const { app } = setup()

    const res = await request(app)
      .get(`${ORDERS}/42`)
      .set('authorization', await bearer(NOW))

    expect(res.status).toBe(400)
    expect(body(res).error.code).toBe('ValidationError')
    expect(fieldPaths(res)).toEqual(['id'])
  })
})

describe('POST /orders', () => {
  it('opens an empty draft and answers 201 with it', async () => {
    const { app } = setup()

    const res = await request(app)
      .post(ORDERS)
      .set('authorization', await bearer(NOW))
      .send({ reference: '  PO-2002 ' })

    expect(res.status).toBe(201)
    expect(res.body).toEqual({
      data: { ...ACME_DRAFT, id: testUuid(1), reference: 'PO-2002', lines: [], totalCents: 0 }
    })
  })

  it('answers 409 when the organization already has that reference', async () => {
    const { app } = setup()

    const res = await request(app)
      .post(ORDERS)
      .set('authorization', await bearer(NOW))
      .send({ reference: 'PO-1001' })

    expect(res.status).toBe(409)
    expect(res.body).toEqual({
      error: { code: 'OrderReferenceTaken', message: 'An order with reference PO-1001 already exists' }
    })
  })

  it.each([
    ['no reference', {}, ['reference']],
    ['a blank reference', { reference: '  ' }, ['reference']],
    ['a field it does not know', { reference: 'PO-9', status: 'placed' }, ['']]
  ])('answers 400 for a body with %s, naming the field', async (_label, payload, paths) => {
    const { app } = setup()

    const res = await request(app)
      .post(ORDERS)
      .set('authorization', await bearer(NOW))
      .send(payload)

    expect(res.status).toBe(400)
    expect(body(res).error).toMatchObject({ code: 'ValidationError', message: 'Invalid input' })
    expect(fieldPaths(res)).toEqual(paths)
  })
})

describe('POST /orders/:id/lines', () => {
  it("adds a line at the catalog's price and answers with the whole order", async () => {
    const { app } = setup()

    const res = await request(app)
      .post(`${ORDERS}/${ORDER_ID}/lines`)
      .set('authorization', await bearer(NOW))
      .send({ sku: 'GADGET-2', quantity: 3 })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      data: {
        ...ACME_DRAFT,
        lines: [...ACME_DRAFT.lines, { sku: 'GADGET-2', quantity: 3, unitPriceCents: 99 }],
        totalCents: 2797
      }
    })
  })

  it('keeps the price a line was added at when the product gets a new price', async () => {
    const { app } = setup([aDraftOrder()])
    const authorization = await bearer(NOW)
    await request(app).post(`${ORDERS}/${ORDER_ID}/lines`).set({ authorization }).send({ sku: 'GADGET-2', quantity: 3 })

    const repriced = await request(app)
      .put(`/api/products/${OTHER_PRODUCT_ID}/price`)
      .set({ authorization })
      .send({ priceCents: 5000 })
    const res = await request(app).get(`${ORDERS}/${ORDER_ID}`).set({ authorization })

    expect(repriced.status).toBe(200)
    expect(body(res).data).toMatchObject({
      lines: [{ sku: 'GADGET-2', quantity: 3, unitPriceCents: 99 }],
      totalCents: 297
    })
  })

  it('answers 422 for a sku the catalog does not have', async () => {
    const { app } = setup()

    const res = await request(app)
      .post(`${ORDERS}/${ORDER_ID}/lines`)
      .set('authorization', await bearer(NOW))
      .send({ sku: 'NO-SUCH-THING', quantity: 1 })

    expect(res.status).toBe(422)
    expect(res.body).toEqual({
      error: { code: 'UnknownSku', message: 'No product with SKU NO-SUCH-THING in the catalog' }
    })
  })

  it("answers 422 for a sku that only another organization's catalog has", async () => {
    const { app } = setup()

    const res = await request(app)
      .post(`${ORDERS}/${OTHER_ORDER_ID}/lines`)
      .set('authorization', await bearer(NOW, { sub: GRACE, claims: { org: GLOBEX } }))
      .send({ sku: 'GADGET-2', quantity: 1 })

    expect(res.status).toBe(422)
  })

  it('answers 409 for a sku the order already has', async () => {
    const { app } = setup()

    const res = await request(app)
      .post(`${ORDERS}/${ORDER_ID}/lines`)
      .set('authorization', await bearer(NOW))
      .send({ sku: 'WIDGET-1', quantity: 1 })

    expect(res.status).toBe(409)
    expect(body(res).error.code).toBe('SkuAlreadyOnOrder')
  })

  it('answers 409 for an order that is no longer a draft', async () => {
    const { app } = setup([aPlacedOrder()])

    const res = await request(app)
      .post(`${ORDERS}/${ORDER_ID}/lines`)
      .set('authorization', await bearer(NOW))
      .send({ sku: 'GADGET-2', quantity: 3 })

    expect(res.status).toBe(409)
    expect(res.body).toEqual({
      error: { code: 'OrderNotDraft', message: `Order ${ORDER_ID} is placed, and only a draft can change` }
    })
  })

  it("answers 404 for another organization's order", async () => {
    const { app } = setup()

    const res = await request(app)
      .post(`${ORDERS}/${OTHER_ORDER_ID}/lines`)
      .set('authorization', await bearer(NOW))
      .send({ sku: 'GADGET-2', quantity: 3 })

    expect(res.status).toBe(404)
  })

  it('answers 400 naming every bad field, in the params and in the body', async () => {
    const { app } = setup()

    const res = await request(app)
      .post(`${ORDERS}/42/lines`)
      .set('authorization', await bearer(NOW))
      .send({ sku: 'gadget', quantity: 0 })

    expect(res.status).toBe(400)
    expect(fieldPaths(res)).toEqual(['id', 'sku', 'quantity'])
  })

  it('answers 400 for a body that sets its own price', async () => {
    const { app } = setup()

    const res = await request(app)
      .post(`${ORDERS}/${ORDER_ID}/lines`)
      .set('authorization', await bearer(NOW))
      .send({ sku: 'GADGET-2', quantity: 3, unitPriceCents: 1 })

    expect(res.status).toBe(400)
    expect(fieldPaths(res)).toEqual([''])
  })

  it('answers 409 when someone else changed the order first', async () => {
    const repo = makeFakeOrderRepo([acmeDraft])
    const { app } = makeTestApp({
      products: catalog(),
      orders: {
        ...repo,
        // Loads a copy that is one version behind what is stored
        findById: async (...args) => {
          const found = await repo.findById(...args)
          await repo.update(acmeDraft)
          return found
        }
      }
    })

    const res = await request(app)
      .post(`${ORDERS}/${ORDER_ID}/lines`)
      .set('authorization', await bearer(NOW))
      .send({ sku: 'GADGET-2', quantity: 3 })

    expect(res.status).toBe(409)
    expect(body(res).error.code).toBe('OrderConflict')
  })
})

describe('POST /orders/:id/place', () => {
  it('places a draft that has lines', async () => {
    const { app } = setup()

    const res = await request(app)
      .post(`${ORDERS}/${ORDER_ID}/place`)
      .set('authorization', await bearer(NOW))

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ data: { ...ACME_DRAFT, status: 'placed', placedAt: now } })
  })

  it('answers 409 for a draft without lines', async () => {
    const { app } = setup([aDraftOrder()])

    const res = await request(app)
      .post(`${ORDERS}/${ORDER_ID}/place`)
      .set('authorization', await bearer(NOW))

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ error: { code: 'EmptyOrder', message: `Order ${ORDER_ID} has no lines` } })
  })

  it('answers 409 for an order that was already placed', async () => {
    const { app } = setup([aPlacedOrder()])

    const res = await request(app)
      .post(`${ORDERS}/${ORDER_ID}/place`)
      .set('authorization', await bearer(NOW))

    expect(res.status).toBe(409)
    expect(body(res).error.code).toBe('OrderNotDraft')
  })
})

describe('POST /orders/:id/cancel', () => {
  it('cancels a placed order, keeping when it was placed', async () => {
    const { app } = setup([aPlacedOrder()])

    const res = await request(app)
      .post(`${ORDERS}/${ORDER_ID}/cancel`)
      .set('authorization', await bearer(NOW))

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      data: { ...ACME_DRAFT, status: 'cancelled', placedAt: LATER.toISOString(), cancelledAt: now, updatedAt: now }
    })
  })

  it('answers 200 with the same order when it is cancelled a second time', async () => {
    const { app } = setup()
    const cancel = async () =>
      request(app)
        .post(`${ORDERS}/${ORDER_ID}/cancel`)
        .set('authorization', await bearer(NOW))

    const first = await cancel()
    const second = await cancel()

    expect(second.status).toBe(200)
    expect(second.body).toEqual(first.body)
  })

  it("answers 404 for another organization's order", async () => {
    const { app } = setup()

    const res = await request(app)
      .post(`${ORDERS}/${OTHER_ORDER_ID}/cancel`)
      .set('authorization', await bearer(NOW))

    expect(res.status).toBe(404)
  })
})
