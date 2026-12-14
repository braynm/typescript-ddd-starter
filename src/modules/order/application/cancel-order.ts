import { Result } from 'better-result'
import { cancel, type CancelledOrder } from '../domain/order'
import type { OrderId } from '../domain/values'
import type { OrderRepository } from './ports'
import { saved } from './saved'
import type { Principal } from '@/shared/access/principal'
import type { Clock } from '@/shared/ports'

export const cancelOrder =
  (deps: Readonly<{ orders: OrderRepository; clock: Clock }>) => (principal: Principal, id: OrderId) =>
    Result.gen(async function* () {
      const order = yield* Result.await(deps.orders.findById(principal.organizationId, id))
      // Cancelling twice is not an error, so a client can retry a request whose answer it never got.
      if (order.status === 'cancelled') return Result.ok<CancelledOrder>(order)

      const cancelled = cancel(order, deps.clock.now())
      yield* Result.await(deps.orders.update(cancelled))
      return Result.ok(saved(cancelled))
    })
