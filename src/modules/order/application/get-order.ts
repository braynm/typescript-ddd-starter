import type { OrderId } from '../domain/values'
import type { OrderRepository } from './ports'
import type { Principal } from '@/shared/access/principal'

export const getOrder = (deps: Readonly<{ orders: OrderRepository }>) => (principal: Principal, id: OrderId) =>
  deps.orders.findById(principal.organizationId, id)
