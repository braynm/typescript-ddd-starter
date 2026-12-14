import { createProduct, type Product } from '@/modules/catalog/domain/product'
import { ProductId, ProductName } from '@/modules/catalog/domain/values'
import {
  addLine,
  cancel,
  openDraft,
  place,
  type CancelledOrder,
  type DraftOrder,
  type OrderLine,
  type PlacedOrder
} from '@/modules/order/domain/order'
import { OrderId, OrderReference, Quantity } from '@/modules/order/domain/values'
import type { Principal } from '@/shared/access/principal'
import { OrganizationId, UserId } from '@/shared/ids'
import { Money, Sku } from '@/shared/values'

// Fixed values and builders for tests. Every value goes through its real brand, so no test needs a cast.

// A valid v4 uuid per number, so a test can make as many distinct ids as it needs and still read them
export const testUuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const NOW = new Date('2026-03-01T10:00:00.000Z')
export const LATER = new Date('2026-03-02T15:30:00.000Z')
export const MUCH_LATER = new Date('2026-03-05T09:00:00.000Z')

export const ADA = UserId.parse('3f6a8c1e-5b7d-4e9f-a1c3-5e7b9d1f3a5c')
export const GRACE = UserId.parse('7c9e1a3b-5d7f-4b1c-9e3a-5c7d9f1b3e5a')

// Two organizations, so tests can check that one never sees the other's data
export const ACME = OrganizationId.parse('a1c3e5f7-1b3d-4f5a-8c7e-9a1b3c5d7e9f')
export const GLOBEX = OrganizationId.parse('b2d4f6a8-2c4e-4a6b-9d8f-0b2c4d6e8f0a')

export const ADA_AT_ACME: Principal = { userId: ADA, organizationId: ACME }
export const GRACE_AT_ACME: Principal = { userId: GRACE, organizationId: ACME }

export const ORDER_ID = OrderId.parse('5b0c2a51-6f3e-4c8a-9d71-0e2f4b6a8c13')
export const OTHER_ORDER_ID = OrderId.parse('9e7d1c3b-2a4f-4e6d-8b5a-1c3e5f7a9b2d')

export const WIDGET = Sku.parse('WIDGET-1')
export const GADGET = Sku.parse('GADGET-2')

export const aLine = (overrides: Partial<OrderLine> = {}): OrderLine => ({
  sku: WIDGET,
  quantity: Quantity.parse(2),
  unitPrice: WIDGET_PRICE,
  ...overrides
})

type DraftOptions = Partial<Readonly<{ id: OrderId; organizationId: OrganizationId; reference: string }>>

// An empty draft that Ada opened for Acme at NOW
export const aDraftOrder = (options: DraftOptions = {}): DraftOrder =>
  openDraft({
    id: options.id ?? ORDER_ID,
    organizationId: options.organizationId ?? ACME,
    reference: OrderReference.parse(options.reference ?? 'PO-1001'),
    by: ADA,
    now: NOW
  })

// A draft with these lines, each added at NOW. By default, one line of widgets.
export const aDraftWithLines = (lines: readonly OrderLine[] = [aLine()], options: DraftOptions = {}): DraftOrder =>
  lines.reduce((order, line) => addLine(order, line, NOW).unwrap(), aDraftOrder(options))

// A one-line order placed at LATER
export const aPlacedOrder = (options: DraftOptions = {}): PlacedOrder =>
  place(aDraftWithLines([aLine()], options), LATER).unwrap()

// A placed order cancelled at MUCH_LATER
export const aCancelledOrder = (options: DraftOptions = {}): CancelledOrder => cancel(aPlacedOrder(options), MUCH_LATER)

export const PRODUCT_ID = ProductId.parse('2c4e6a80-1b3d-4f5a-9c7e-8a0b2c4d6e8f')
export const OTHER_PRODUCT_ID = ProductId.parse('4e6a8c02-3d5f-4b7c-8e9a-0c2d4e6f8a0b')

// What Acme's catalog charges for each sku. aLine() is a line of widgets at this price.
export const WIDGET_PRICE = Money.parse(1250)
export const GADGET_PRICE = Money.parse(99)

type ProductOptions = Partial<
  Readonly<{ id: ProductId; organizationId: OrganizationId; sku: Sku; name: string; price: Money }>
>

// A product Ada added to Acme's catalog at NOW. By default, the widget.
export const aProduct = (options: ProductOptions = {}): Product =>
  createProduct({
    id: options.id ?? PRODUCT_ID,
    organizationId: options.organizationId ?? ACME,
    sku: options.sku ?? WIDGET,
    name: ProductName.parse(options.name ?? 'Widget'),
    price: options.price ?? WIDGET_PRICE,
    by: ADA,
    now: NOW
  })

export const aGadget = (options: ProductOptions = {}): Product =>
  aProduct({ id: OTHER_PRODUCT_ID, sku: GADGET, name: 'Gadget', price: GADGET_PRICE, ...options })
