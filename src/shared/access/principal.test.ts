import { describe, expect, it } from 'vitest'
import { TokenClaims } from './principal'
import { ACME, ADA } from '../../../test/builders'

describe('TokenClaims', () => {
  it('keeps only sub and org, whatever else the token carries', () => {
    expect(TokenClaims.parse({ sub: ADA, org: ACME, iat: 1, exp: 2, email: 'ada@example.com' })).toStrictEqual({
      sub: ADA,
      org: ACME
    })
  })

  it.each([
    ['no sub', { org: ACME }],
    ['a sub that is not a uuid', { sub: '42', org: ACME }],
    ['no org', { sub: ADA }],
    ['an org that is not a uuid', { sub: ADA, org: 'acme' }],
    ['the org as an object', { sub: ADA, org: { id: ACME } }]
  ])('rejects claims with %s', (_label, claims) => {
    expect(TokenClaims.safeParse(claims).success).toBe(false)
  })
})
