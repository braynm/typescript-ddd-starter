import { Result } from 'better-result'
import { place, requireDraft } from '../domain/order'
import type { OrderId } from '../domain/values'
import type { OrderRepository } from './ports'
import { saved } from './saved'
import type { Principal } from '@/shared/access/principal'
import type { Clock } from '@/shared/ports'

export const placeOrder =
  (deps: Readonly<{ orders: OrderRepository; clock: Clock }>) => (principal: Principal, id: OrderId) =>
    Result.gen(async function* () {
      const order = yield* Result.await(deps.orders.findById(principal.organizationId, id))
      const draft = yield* requireDraft(order)
      const placed = yield* place(draft, deps.clock.now())
      yield* Result.await(deps.orders.update(placed))
      return Result.ok(saved(placed))
    })
