import { describe, expect, it } from 'vitest'
import { changePrice, createProduct } from './product'
import { ProductName } from './values'
import { Money } from '@/shared/values'
import { ACME, ADA, LATER, NOW, PRODUCT_ID, WIDGET, WIDGET_PRICE, aProduct } from '../../../../test/builders'

describe('createProduct', () => {
  it('creates a product, recording who added it and when', () => {
    const product = createProduct({
      id: PRODUCT_ID,
      organizationId: ACME,
      sku: WIDGET,
      name: ProductName.parse('Widget'),
      price: WIDGET_PRICE,
      by: ADA,
      now: NOW
    })

    expect(product).toEqual({
      id: PRODUCT_ID,
      organizationId: ACME,
      sku: 'WIDGET-1',
      name: 'Widget',
      price: 1250,
      createdBy: ADA,
      createdAt: NOW,
      updatedAt: NOW
    })
  })
})

describe('changePrice', () => {
  it('changes only the price and when the product was last updated', () => {
    const product = aProduct()

    expect(changePrice(product, Money.parse(1500), LATER)).toEqual({ ...product, price: 1500, updatedAt: LATER })
  })

  it('leaves the product it was given unchanged', () => {
    const product = aProduct()

    changePrice(product, Money.parse(1500), LATER)

    expect(product.price).toBe(WIDGET_PRICE)
  })
})
