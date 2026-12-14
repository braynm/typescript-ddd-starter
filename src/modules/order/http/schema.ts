import { z } from 'zod'
import { OrderId, OrderReference, Quantity } from '../domain/values'
import { Sku } from '@/shared/values'

// What each route accepts. The fields are the domain's value objects, so a parsed request
// is already made of domain types, and the use case never checks them again.

export const OrderParams = z.strictObject({ id: OrderId })

export const OpenOrderBody = z.strictObject({ reference: OrderReference })

// No price: it comes from the catalog, not from the caller
export const AddOrderLineBody = z.strictObject({ sku: Sku, quantity: Quantity })
