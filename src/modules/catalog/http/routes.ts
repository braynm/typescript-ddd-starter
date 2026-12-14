import { Result } from 'better-result'
import { Router } from 'express'
import type { CatalogUseCases } from '../application/use-cases'
import { toProductResponse } from './product-response'
import { AddProductBody, ChangePriceBody, ProductParams } from './schema'
import { SHARED_STATUS, paramsAndBody, route } from '@/shared/http/route'
import { parseWith } from '@/shared/result/parse'

const STATUS = {
  ...SHARED_STATUS,
  ProductNotFound: 404,
  SkuTaken: 409
} as const

// priceOfSku has no route: it answers other modules, through src/use-cases.ts.
export const productRoutes = (useCases: Pick<CatalogUseCases, 'addProduct' | 'listProducts' | 'changeProductPrice'>) =>
  Router()
    .get(
      '/',
      route(STATUS, {
        parse: () => Result.ok(undefined),
        run: (principal) => useCases.listProducts(principal),
        toData: (products) => products.map(toProductResponse)
      })
    )
    .post(
      '/',
      route(STATUS, {
        parse: (req) => parseWith(AddProductBody)(req.body),
        run: (principal, { priceCents, ...product }) =>
          useCases.addProduct(principal, { ...product, price: priceCents }),
        toData: toProductResponse,
        okStatus: 201
      })
    )
    .put(
      '/:id/price',
      route(STATUS, {
        parse: (req) => paramsAndBody(req, ProductParams, ChangePriceBody),
        run: (principal, { params, body }) => useCases.changeProductPrice(principal, params.id, body.priceCents),
        toData: toProductResponse
      })
    )
