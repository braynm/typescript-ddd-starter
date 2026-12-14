import { describe, expect, it, vi } from 'vitest'
import { loadPrincipal } from './load-principal'
import { makeVerifyToken } from './verify-token'
import { expectErr, expectOk } from '@/shared/result/testing'
import { ACME, ADA, GLOBEX, GRACE } from '../../../test/builders'
import { TEST_TOKEN_RULES, signToken } from '../../../test/tokens'

const LOGIN = new Date('2026-03-01T10:00:00.000Z')
const verifyToken = makeVerifyToken({
  ...TEST_TOKEN_RULES,
  clock: { now: () => new Date('2026-03-01T10:30:00.000Z') }
})
const load = loadPrincipal({ verifyToken })

describe('loadPrincipal', () => {
  it('returns the user and organization from the token', async () => {
    expect(expectOk(await load(`Bearer ${await signToken(LOGIN)}`))).toEqual({ userId: ADA, organizationId: ACME })
  })

  it('reads the user from sub and the organization from org, whoever they are', async () => {
    const token = await signToken(LOGIN, { sub: GRACE, claims: { org: GLOBEX } })

    expect(expectOk(await load(`Bearer ${token}`))).toEqual({ userId: GRACE, organizationId: GLOBEX })
  })

  it.each([
    ['a lowercase scheme', (token: string) => `bearer ${token}`],
    ['several spaces', (token: string) => `Bearer   ${token}`]
  ])('accepts a header with %s', async (_label, header) => {
    expectOk(await load(header(await signToken(LOGIN))))
  })

  it.each([
    ['no header', () => undefined],
    ['an empty header', () => ''],
    ['another scheme', (token: string) => `Basic ${token}`],
    ['no scheme', (token: string) => token],
    ['the scheme alone', () => 'Bearer'],
    ['text after the token', (token: string) => `Bearer ${token} extra`]
  ])('returns Unauthenticated for %s', async (_label, header) => {
    expectErr(await load(header(await signToken(LOGIN))), 'Unauthenticated')
  })

  it('returns Unauthenticated for a token the verifier rejects', async () => {
    const token = await signToken(LOGIN, { secret: 'another-secret-that-is-also-long-enough' })

    expectErr(await load(`Bearer ${token}`), 'Unauthenticated')
  })

  it.each([
    ['no org', { claims: {} }, 'org'],
    ['an org that is not a uuid', { claims: { org: 'acme' } }, 'org'],
    ['a sub that is not a uuid', { sub: 'ada' }, 'sub']
  ])('returns Unauthenticated for a signed token with %s, and names the claim', async (_label, options, claim) => {
    const token = await signToken(LOGIN, options)

    const error = expectErr(await load(`Bearer ${token}`), 'Unauthenticated')

    expect(error.message).toContain(claim)
  })

  it('never verifies anything without a bearer header', async () => {
    const verify = vi.fn(verifyToken)

    await loadPrincipal({ verifyToken: verify })('Basic something')

    expect(verify).not.toHaveBeenCalled()
  })
})
