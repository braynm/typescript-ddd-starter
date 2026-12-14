import { z } from 'zod'
import { NOT_PLAIN_TEXT, isPlainText } from '@/shared/values'

export const ProductId = z.uuid().brand<'ProductId'>()
export type ProductId = z.infer<typeof ProductId>

export const ProductName = z.string().trim().min(1).max(120).refine(isPlainText, NOT_PLAIN_TEXT).brand<'ProductName'>()
export type ProductName = z.infer<typeof ProductName>
