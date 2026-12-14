import { describe, expect, it } from 'vitest'
import { makeVerifyToken } from './verify-token'
import { expectErr, expectOk } from '@/shared/result/testing'
import { ACME, ADA } from '../../../test/builders'
import {
  TEST_AUDIENCE,
  TEST_ISSUER,
  TEST_TOKEN_RULES,
  signClaims,
  signToken,
  unsignedToken
} from '../../../test/tokens'

// signToken's tokens last one hour
const ISSUED = new Date('2026-03-01T10:00:00.000Z')
const at = (date: string) => makeVerifyToken({ ...TEST_TOKEN_RULES, clock: { now: () => new Date(date) } })
const verify = at('2026-03-01T10:30:00.000Z')
// A JWT's iat and exp are in seconds
const seconds = (date: string) => Math.floor(new Date(date).getTime() / 1000)
const OTHER_SECRET = 'another-secret-that-is-also-long-enough'

describe('makeVerifyToken', () => {
  it('accepts a token signed with the secret, and returns its claims', async () => {
    const claims = expectOk(await verify(await signToken(ISSUED)))

    expect(claims).toMatchObject({ sub: ADA, org: ACME })
  })

  it('accepts a token until the moment it expires', async () => {
    expectOk(await at('2026-03-01T10:59:59.000Z')(await signToken(ISSUED)))
  })

  it('accepts a token up to 30 seconds after it expired, since clocks differ', async () => {
    expectOk(await at('2026-03-01T11:00:29.000Z')(await signToken(ISSUED)))
  })

  it('rejects a token that expired more than 30 seconds ago', async () => {
    const error = expectErr(await at('2026-03-01T11:00:31.000Z')(await signToken(ISSUED)), 'Unauthenticated')

    expect(error.message).toContain('ERR_JWT_EXPIRED')
  })

  // Every claim a token must carry. Each case below leaves one out.
  const complete = {
    sub: ADA,
    org: ACME,
    iss: TEST_ISSUER,
    aud: TEST_AUDIENCE,
    iat: seconds('2026-03-01T10:00:00.000Z'),
    exp: seconds('2026-03-01T11:00:00.000Z')
  }
  const without = (claim: keyof typeof complete) =>
    Object.fromEntries(Object.entries(complete).filter(([name]) => name !== claim))

  it('accepts a token with exactly the required claims', async () => {
    expectOk(await verify(await signClaims(complete)))
  })

  it.each([
    ['exp', 'it would never expire'],
    ['iat', 'its age is unknown'],
    ['sub', 'it names nobody'],
    ['iss', 'nobody says who signed it'],
    ['aud', 'it may be meant for another service']
  ] as const)('rejects a token without %s, because %s', async (claim, _reason) => {
    const error = expectErr(await verify(await signClaims(without(claim))), 'Unauthenticated')

    expect(error.message).toContain('ERR_JWT_CLAIM_VALIDATION_FAILED')
  })

  it('rejects a token from another issuer, even when it is signed with the same secret', async () => {
    const error = expectErr(await verify(await signToken(ISSUED, { issuer: 'billing-service' })), 'Unauthenticated')

    expect(error.message).toContain('ERR_JWT_CLAIM_VALIDATION_FAILED')
  })

  it('rejects a token meant for another audience, even when it is signed with the same secret', async () => {
    const error = expectErr(await verify(await signToken(ISSUED, { audience: 'billing-api' })), 'Unauthenticated')

    expect(error.message).toContain('ERR_JWT_CLAIM_VALIDATION_FAILED')
  })

  it('rejects a token issued more than a day ago, though its own exp is a year away', async () => {
    const yearLong = await signToken(ISSUED, { lifetimeSeconds: 365 * 24 * 60 * 60 })

    expectOk(await at('2026-03-02T09:59:00.000Z')(yearLong))
    const error = expectErr(await at('2026-03-02T10:01:00.000Z')(yearLong), 'Unauthenticated')
    expect(error.message).toContain('ERR_JWT_EXPIRED')
  })

  it('rejects a token issued in the future, beyond the 30 seconds that clocks may differ', async () => {
    const token = await signToken(ISSUED)

    expectOk(await at('2026-03-01T09:59:40.000Z')(token))
    expectErr(await at('2026-03-01T09:50:00.000Z')(token), 'Unauthenticated')
  })

  it('rejects a token signed with another secret', async () => {
    expectErr(await verify(await signToken(ISSUED, { secret: OTHER_SECRET })), 'Unauthenticated')
  })

  it('rejects a token whose claims were changed after signing', async () => {
    const [header, , signature] = (await signToken(ISSUED)).split('.')
    const otherClaims = Buffer.from(
      JSON.stringify({
        sub: ADA,
        org: 'someone-else',
        iat: seconds('2026-03-01T10:00:00.000Z'),
        exp: seconds('2026-03-01T11:00:00.000Z')
      })
    ).toString('base64url')

    expectErr(await verify(`${header}.${otherClaims}.${signature}`), 'Unauthenticated')
  })

  it('rejects an HS512 token signed with the right secret, because only HS256 is allowed', async () => {
    const error = expectErr(await verify(await signToken(ISSUED, { alg: 'HS512' })), 'Unauthenticated')

    expect(error.message).toContain('ERR_JOSE_ALG_NOT_ALLOWED')
  })

  it('rejects a token with "alg": "none" and no signature', async () => {
    expectErr(await verify(unsignedToken()), 'Unauthenticated')
  })

  it.each(['', 'not-a-token', 'a.b.c'])('rejects %j', async (token) => {
    expectErr(await verify(token), 'Unauthenticated')
  })

  it('never puts the token in the error message', async () => {
    const token = await signToken(ISSUED, { secret: OTHER_SECRET })

    const error = expectErr(await verify(token), 'Unauthenticated')

    expect(error.message).not.toContain(token)
    expect(error.message).not.toContain(token.split('.')[2])
  })
})
