import { z } from 'zod'
import { NOT_PLAIN_TEXT, isPlainText } from '@/shared/values'

// Value objects: a schema and a branded type of the same name. The only way to get the type is to
// parse, so a function that takes a Quantity never has to check it again.
// Sku and Money are in shared/values.ts, because the catalog module uses them too.

export const OrderId = z.uuid().brand<'OrderId'>()
export type OrderId = z.infer<typeof OrderId>

// The customer's own name for the order, such as a purchase order number. Unique within an organization.
export const OrderReference = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isPlainText, NOT_PLAIN_TEXT)
  .brand<'OrderReference'>()
export type OrderReference = z.infer<typeof OrderReference>

export const Quantity = z.int().min(1).max(10_000).brand<'Quantity'>()
export type Quantity = z.infer<typeof Quantity>
