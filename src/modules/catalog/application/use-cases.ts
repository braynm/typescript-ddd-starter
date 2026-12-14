import { addProduct } from './add-product'
import { changeProductPrice } from './change-product-price'
import { listProducts } from './list-products'
import { priceOfSku } from './price-of-sku'

// Every dep the catalog use cases need, together
export type CatalogDeps = Parameters<typeof addProduct>[0] &
  Parameters<typeof listProducts>[0] &
  Parameters<typeof changeProductPrice>[0] &
  Parameters<typeof priceOfSku>[0]

export const makeCatalogUseCases = (deps: CatalogDeps) => ({
  addProduct: addProduct(deps),
  listProducts: listProducts(deps),
  changeProductPrice: changeProductPrice(deps),
  priceOfSku: priceOfSku(deps)
})

export type CatalogUseCases = ReturnType<typeof makeCatalogUseCases>
