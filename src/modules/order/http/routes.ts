import { Result } from 'better-result'
import { Router } from 'express'
import type { OrderUseCases } from '../application/use-cases'
import { toOrderResponse } from './order-response'
import { AddOrderLineBody, OpenOrderBody, OrderParams } from './schema'
import { SHARED_STATUS, paramsAndBody, route } from '@/shared/http/route'
import { parseWith } from '@/shared/result/parse'

// The status of every error an order route can return. Leave one out and the route stops compiling.
const STATUS = {
  ...SHARED_STATUS,
  OrderNotFound: 404,
  OrderNotDraft: 409,
  SkuAlreadyOnOrder: 409,
  EmptyOrder: 409,
  OrderReferenceTaken: 409,
  OrderConflict: 409,
  // The request is well-formed, but it names a product the catalog does not have
  UnknownSku: 422
} as const

export const orderRoutes = (useCases: OrderUseCases) =>
  Router()
    .get(
      '/',
      route(STATUS, {
        parse: () => Result.ok(undefined),
        run: (principal) => useCases.listOrders(principal),
        toData: (orders) => orders.map(toOrderResponse)
      })
    )
    .post(
      '/',
      route(STATUS, {
        parse: (req) => parseWith(OpenOrderBody)(req.body),
        run: (principal, body) => useCases.openOrder(principal, body),
        toData: toOrderResponse,
        okStatus: 201
      })
    )
    .get(
      '/:id',
      route(STATUS, {
        parse: (req) => parseWith(OrderParams)(req.params),
        run: (principal, { id }) => useCases.getOrder(principal, id),
        toData: toOrderResponse
      })
    )
    .post(
      '/:id/lines',
      route(STATUS, {
        parse: (req) => paramsAndBody(req, OrderParams, AddOrderLineBody),
        run: (principal, { params, body }) => useCases.addOrderLine(principal, params.id, body),
        toData: toOrderResponse
      })
    )
    .post(
      '/:id/place',
      route(STATUS, {
        parse: (req) => parseWith(OrderParams)(req.params),
        run: (principal, { id }) => useCases.placeOrder(principal, id),
        toData: toOrderResponse
      })
    )
    .post(
      '/:id/cancel',
      route(STATUS, {
        parse: (req) => parseWith(OrderParams)(req.params),
        run: (principal, { id }) => useCases.cancelOrder(principal, id),
        toData: toOrderResponse
      })
    )
