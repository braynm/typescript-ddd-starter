import { Result } from 'better-result'
import { createProduct } from '../domain/product'
import { ProductId, type ProductName } from '../domain/values'
import type { ProductRepository } from './ports'
import type { Principal } from '@/shared/access/principal'
import type { Clock, Ids } from '@/shared/ports'
import type { Money, Sku } from '@/shared/values'

export const addProduct =
  (deps: Readonly<{ products: ProductRepository; clock: Clock; ids: Ids }>) =>
  (principal: Principal, input: Readonly<{ sku: Sku; name: ProductName; price: Money }>) =>
    Result.gen(async function* () {
      const product = createProduct({
        id: ProductId.parse(deps.ids.next()),
        organizationId: principal.organizationId,
        sku: input.sku,
        name: input.name,
        price: input.price,
        by: principal.userId,
        now: deps.clock.now()
      })

      yield* Result.await(deps.products.insert(product))
      return Result.ok(product)
    })
