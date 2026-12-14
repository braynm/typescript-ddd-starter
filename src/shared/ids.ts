import { z } from 'zod'

// Ids that more than one module uses. A module's own ids live in its domain/values.ts.

export const UserId = z.uuid().brand<'UserId'>()
export type UserId = z.infer<typeof UserId>

export const OrganizationId = z.uuid().brand<'OrganizationId'>()
export type OrganizationId = z.infer<typeof OrganizationId>
