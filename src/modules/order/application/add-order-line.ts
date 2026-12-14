import { Result } from 'better-result'
import { addLine, requireDraft } from '../domain/order'
import type { OrderId, Quantity } from '../domain/values'
import type { OrderRepository, ProductPrices } from './ports'
import { saved } from './saved'
import type { Principal } from '@/shared/access/principal'
import type { Clock } from '@/shared/ports'
import type { Sku } from '@/shared/values'

// Every use case that changes an order has this shape: load, check the state, apply a domain function, save.
// This one also asks for the price. The line keeps the price it was added at, so a later price change
// never alters an order.
export const addOrderLine =
  (deps: Readonly<{ orders: OrderRepository; prices: ProductPrices; clock: Clock }>) =>
  (principal: Principal, id: OrderId, input: Readonly<{ sku: Sku; quantity: Quantity }>) =>
    Result.gen(async function* () {
      const order = yield* Result.await(deps.orders.findById(principal.organizationId, id))
      const draft = yield* requireDraft(order)
      const unitPrice = yield* Result.await(deps.prices.priceOf(principal.organizationId, input.sku))
      const changed = yield* addLine(draft, { sku: input.sku, quantity: input.quantity, unitPrice }, deps.clock.now())
      yield* Result.await(deps.orders.update(changed))
      return Result.ok(saved(changed))
    })
