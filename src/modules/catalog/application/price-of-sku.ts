import { Result } from 'better-result'
import type { ProductRepository } from './ports'
import type { OrganizationId } from '@/shared/ids'
import type { Sku } from '@/shared/values'

// The catalog's answer to other modules, not to a route. So it takes an organization, not a Principal:
// the module that asks has already decided who the caller is.
export const priceOfSku =
  (deps: Readonly<{ products: ProductRepository }>) => (organizationId: OrganizationId, sku: Sku) =>
    deps.products.findBySku(organizationId, sku).then(Result.map((product) => product.price))
