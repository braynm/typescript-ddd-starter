import { Result } from 'better-result'
import { TokenClaims, Unauthenticated, type Principal } from './principal'
import type { VerifyToken } from './verify-token'
import { parseWith } from '@/shared/result/parse'

// "Authorization: Bearer <token>". The scheme's case doesn't matter (RFC 9110).
const BEARER_HEADER = /^bearer\s+(\S+)$/i

// Says who sent a request, from its Authorization header.
// A check that needs storage, such as "is this user still a member of the organization", goes here as one more dep.
export const loadPrincipal = (deps: Readonly<{ verifyToken: VerifyToken }>) => (authorization: string | undefined) =>
  Result.gen(async function* () {
    const token = BEARER_HEADER.exec(authorization ?? '')?.[1]
    if (token === undefined) {
      return Result.err(new Unauthenticated({ message: 'No bearer token in the Authorization header' }))
    }

    const claims = yield* Result.await(deps.verifyToken(token))
    const session = yield* parseWith(TokenClaims)(claims).mapError(
      (error) => new Unauthenticated({ message: `Token claims are malformed: ${error.message}` })
    )

    const principal: Principal = { userId: session.sub, organizationId: session.org }
    return Result.ok(principal)
  })

export type LoadPrincipal = ReturnType<typeof loadPrincipal>
