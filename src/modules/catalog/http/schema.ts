import { z } from 'zod'
import { ProductId, ProductName } from '../domain/values'
import { Money, Sku } from '@/shared/values'

export const ProductParams = z.strictObject({ id: ProductId })

export const AddProductBody = z.strictObject({ sku: Sku, name: ProductName, priceCents: Money })

export const ChangePriceBody = z.strictObject({ priceCents: Money })
