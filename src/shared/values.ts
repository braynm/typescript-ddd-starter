import { z } from 'zod'

// The shared kernel: value objects that more than one module speaks in. A module's own value objects
// live in its domain/values.ts. Move one here only when a second module needs it, because every module
// then depends on its rules.

// Text a person types on one line, that Postgres stores and gives back unchanged. A text column refuses
// a NUL byte outright, and half of a surrogate pair comes back as a different character.
// Use it for names and references: z.string().trim().min(1).refine(isPlainText, NOT_PLAIN_TEXT)
export const isPlainText = (text: string): boolean => !/\p{Cc}/u.test(text) && text.isWellFormed()
export const NOT_PLAIN_TEXT = 'Must not contain control characters'

// A product's code, as the catalog lists it and an order line refers to it
export const Sku = z
  .string()
  .regex(/^[A-Z0-9][A-Z0-9-]{0,63}$/)
  .brand<'Sku'>()
export type Sku = z.infer<typeof Sku>

// An amount in cents, so sums stay exact. One currency for the whole app.
export const Money = z.int().min(0).max(1_000_000_000).brand<'Money'>()
export type Money = z.infer<typeof Money>
