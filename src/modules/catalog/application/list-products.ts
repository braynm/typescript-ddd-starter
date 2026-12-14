import type { ProductRepository } from './ports'
import type { Principal } from '@/shared/access/principal'

export const listProducts = (deps: Readonly<{ products: ProductRepository }>) => (principal: Principal) =>
  deps.products.listByOrganization(principal.organizationId)
