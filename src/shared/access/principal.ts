import { TaggedError } from 'better-result'
import { z } from 'zod'
import { OrganizationId, UserId } from '@/shared/ids'

// Who is calling, and for which organization. Every use case takes one, and reads only the caller's organization's data.
export type Principal = Readonly<{
  userId: UserId
  organizationId: OrganizationId
}>

export class Unauthenticated extends TaggedError('Unauthenticated')<{
  message: string
}> {}

// The claims a token must carry: sub is the user, org is the organization the user signed in to.
export const TokenClaims = z.object({
  sub: UserId,
  org: OrganizationId
})
