import type { Order } from '../domain/order'

// The order as storage holds it after a successful update, which advances the version by one.
// A use case returns this, so what the caller gets equals what the next findById reads.
export const saved = <O extends Order>(order: O): O => ({ ...order, version: order.version + 1 })
