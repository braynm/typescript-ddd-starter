import { Result } from 'better-result'
import { errors, jwtVerify } from 'jose'
import { Unauthenticated } from './principal'
import type { Clock } from '@/shared/ports'

// Checks a token's signature and expiry. The claims come back unparsed: loadPrincipal parses them.
export type VerifyToken = (token: string) => Promise<Result<unknown, Unauthenticated>>

export type TokenRules = Readonly<{
  secret: string
  // The iss and aud a token must carry
  issuer: string
  audience: string
  // A token issued longer ago than this is refused, even if its exp is later
  maxAgeSeconds: number
}>

// HS256 only, so "none" and every other algorithm are refused. A token must say who the user is (sub),
// who signed it (iss), who it is for (aud), when it was issued (iat), and when it expires (exp).
// iat must not be in the future, nor older than maxAgeSeconds. The issuer's clock may differ from ours by up to 30 seconds.
export const makeVerifyToken = ({
  secret,
  issuer,
  audience,
  maxAgeSeconds,
  clock
}: TokenRules & Readonly<{ clock: Clock }>): VerifyToken => {
  const key = new TextEncoder().encode(secret)
  return (token) =>
    Result.tryPromise({
      try: async () =>
        (
          await jwtVerify(token, key, {
            algorithms: ['HS256'],
            issuer,
            audience,
            clockTolerance: '30s',
            currentDate: clock.now(),
            maxTokenAge: maxAgeSeconds,
            requiredClaims: ['exp', 'iat', 'sub']
          })
        ).payload,
      // Names the reason for the log, such as ERR_JWT_EXPIRED. Never includes the token.
      catch: (cause) =>
        new Unauthenticated({
          message: `Token rejected: ${cause instanceof errors.JOSEError ? cause.code : 'unreadable token'}`
        })
    })
}
