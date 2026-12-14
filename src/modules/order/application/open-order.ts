import { Result } from 'better-result'
import { openDraft } from '../domain/order'
import { OrderId, type OrderReference } from '../domain/values'
import type { OrderRepository } from './ports'
import type { Principal } from '@/shared/access/principal'
import type { Clock, Ids } from '@/shared/ports'

export const openOrder =
  (deps: Readonly<{ orders: OrderRepository; clock: Clock; ids: Ids }>) =>
  (principal: Principal, input: Readonly<{ reference: OrderReference }>) =>
    Result.gen(async function* () {
      const order = openDraft({
        id: OrderId.parse(deps.ids.next()),
        organizationId: principal.organizationId,
        reference: input.reference,
        by: principal.userId,
        now: deps.clock.now()
      })

      yield* Result.await(deps.orders.insert(order))
      return Result.ok(order)
    })
