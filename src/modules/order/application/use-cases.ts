import { addOrderLine } from './add-order-line'
import { cancelOrder } from './cancel-order'
import { getOrder } from './get-order'
import { listOrders } from './list-orders'
import { openOrder } from './open-order'
import { placeOrder } from './place-order'

// Every dep the order use cases need, together
export type OrderDeps = Parameters<typeof openOrder>[0] &
  Parameters<typeof addOrderLine>[0] &
  Parameters<typeof placeOrder>[0] &
  Parameters<typeof cancelOrder>[0] &
  Parameters<typeof getOrder>[0] &
  Parameters<typeof listOrders>[0]

// The order use cases with their deps in place. Each still takes the caller's Principal and its input.
export const makeOrderUseCases = (deps: OrderDeps) => ({
  openOrder: openOrder(deps),
  addOrderLine: addOrderLine(deps),
  placeOrder: placeOrder(deps),
  cancelOrder: cancelOrder(deps),
  getOrder: getOrder(deps),
  listOrders: listOrders(deps)
})

export type OrderUseCases = ReturnType<typeof makeOrderUseCases>
