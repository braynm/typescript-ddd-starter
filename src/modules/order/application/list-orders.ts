import type { OrderRepository } from './ports'
import type { Principal } from '@/shared/access/principal'

export const listOrders = (deps: Readonly<{ orders: OrderRepository }>) => (principal: Principal) =>
  deps.orders.listByOrganization(principal.organizationId)
