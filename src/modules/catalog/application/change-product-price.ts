import { Result } from 'better-result'
import { changePrice } from '../domain/product'
import type { ProductId } from '../domain/values'
import type { ProductRepository } from './ports'
import type { Principal } from '@/shared/access/principal'
import type { Clock } from '@/shared/ports'
import type { Money } from '@/shared/values'

export const changeProductPrice =
  (deps: Readonly<{ products: ProductRepository; clock: Clock }>) =>
  (principal: Principal, id: ProductId, price: Money) =>
    Result.gen(async function* () {
      const product = yield* Result.await(deps.products.findById(principal.organizationId, id))
      const changed = changePrice(product, price, deps.clock.now())
      yield* Result.await(deps.products.update(changed))
      return Result.ok(changed)
    })
