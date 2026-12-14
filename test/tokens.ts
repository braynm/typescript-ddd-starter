import { SignJWT, UnsecuredJWT } from 'jose'
import { ACME, ADA } from './builders'
import type { TokenRules } from '@/shared/access/verify-token'

export const TEST_SECRET = 'test-secret-that-is-at-least-32-characters'
export const TEST_ISSUER = 'test-identity-provider'
export const TEST_AUDIENCE = 'test-api'

// What the verifier in every test expects of a token. signToken's tokens meet it.
export const TEST_TOKEN_RULES: TokenRules = {
  secret: TEST_SECRET,
  issuer: TEST_ISSUER,
  audience: TEST_AUDIENCE,
  maxAgeSeconds: 24 * 60 * 60
}

const ONE_HOUR_S = 60 * 60
const seconds = (date: Date) => Math.floor(date.getTime() / 1000)

// Signs the token an identity provider would give Ada for Acme: HS256, sub, org, iss, aud, iat, and an exp one hour later.
// Each part can be replaced, to make a token that is wrong in exactly one way.
export const signToken = (
  issuedAt: Date,
  {
    sub = ADA,
    claims = { org: ACME },
    secret = TEST_SECRET,
    alg = 'HS256',
    issuer = TEST_ISSUER,
    audience = TEST_AUDIENCE,
    lifetimeSeconds = ONE_HOUR_S
  }: {
    sub?: string
    claims?: Record<string, unknown>
    secret?: string
    alg?: string
    issuer?: string
    audience?: string
    lifetimeSeconds?: number
  } = {}
) =>
  new SignJWT(claims)
    .setProtectedHeader({ alg, typ: 'JWT' })
    .setSubject(sub)
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt(seconds(issuedAt))
    .setExpirationTime(seconds(issuedAt) + lifetimeSeconds)
    .sign(new TextEncoder().encode(secret))

// Signs exactly these claims with HS256, adding nothing, for tests about a missing claim
export const signClaims = (claims: Record<string, unknown>) =>
  new SignJWT(claims).setProtectedHeader({ alg: 'HS256', typ: 'JWT' }).sign(new TextEncoder().encode(TEST_SECRET))

// A token with "alg": "none" and no signature at all
export const unsignedToken = () =>
  new UnsecuredJWT({ org: ACME }).setSubject(ADA).setIssuer(TEST_ISSUER).setAudience(TEST_AUDIENCE).encode()

// The Authorization header for a token signed at issuedAt. By default, Ada at Acme.
export const bearer = async (issuedAt: Date, options?: Parameters<typeof signToken>[1]) =>
  `Bearer ${await signToken(issuedAt, options)}`
