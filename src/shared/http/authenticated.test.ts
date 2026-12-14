import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { authenticated } from './authenticated'
import { onDefect, requestScope } from './middleware'
import { loadPrincipal } from '@/shared/access/load-principal'
import { makeVerifyToken } from '@/shared/access/verify-token'
import { makeConsoleLogger } from '@/shared/logger'
import { ACME, ADA } from '../../../test/builders'
import { TEST_TOKEN_RULES, bearer, signToken } from '../../../test/tokens'

const LOGIN = new Date('2026-03-01T10:00:00.000Z')
const verifyToken = makeVerifyToken({
  ...TEST_TOKEN_RULES,
  clock: { now: () => new Date('2026-03-01T10:30:00.000Z') }
})

// One route behind authenticated that echoes the Principal. Log lines land in an array.
const setup = () => {
  const lines: Record<string, unknown>[] = []
  const log = makeConsoleLogger({
    level: 'debug',
    write: (line) => lines.push(JSON.parse(line) as Record<string, unknown>)
  })
  const app = express()
  app.use(requestScope(log))
  app.get('/whoami', authenticated(loadPrincipal({ verifyToken })), (_req, res) => {
    res.json(res.locals.principal)
  })
  app.use(onDefect(log))
  return { app, lines }
}

const UNAUTHENTICATED = { error: { code: 'Unauthenticated', message: 'Authentication required' } }

describe('authenticated', () => {
  it("lets a request with a valid token through, with the caller's Principal", async () => {
    const { app } = setup()

    const res = await request(app)
      .get('/whoami')
      .set('Authorization', await bearer(LOGIN))

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ userId: ADA, organizationId: ACME })
  })

  it('answers 401 to a request without a token', async () => {
    const { app } = setup()

    const res = await request(app).get('/whoami')

    expect(res.status).toBe(401)
    expect(res.body).toEqual(UNAUTHENTICATED)
    expect(res.headers['www-authenticate']).toBe('Bearer')
  })

  it('answers every rejection with the same 401, and logs the reason instead', async () => {
    const { app, lines } = setup()
    const headers = [
      `Basic ${await signToken(LOGIN)}`,
      await bearer(LOGIN, { secret: 'another-secret-that-is-also-long-enough' }),
      await bearer(new Date('2026-02-01T00:00:00.000Z')),
      await bearer(LOGIN, { claims: {} })
    ]

    for (const header of headers) {
      const res = await request(app).get('/whoami').set('Authorization', header)
      expect(res.status).toBe(401)
      expect(res.body).toEqual(UNAUTHENTICATED)
    }

    const reasons = lines.filter((line) => line.msg === 'auth.rejected').map((line) => line.reason)
    expect(reasons.slice(0, 3)).toEqual([
      'No bearer token in the Authorization header',
      'Token rejected: ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
      'Token rejected: ERR_JWT_EXPIRED'
    ])
    expect(reasons[3]).toContain('Token claims are malformed')
  })

  it('never writes any part of a token to the log, whether it is accepted or refused, and for whatever reason', async () => {
    const tokens = [
      await signToken(LOGIN),
      await signToken(LOGIN, { secret: 'another-secret-that-is-also-long-enough' }),
      await signToken(new Date('2026-03-01T04:00:00.000Z')),
      await signToken(LOGIN, { sub: 'not-a-uuid' }),
      await signToken(LOGIN, { claims: { org: 'not-a-uuid', email: 'ada@example.com' } })
    ]
    const { app, lines } = setup()

    for (const token of tokens) await request(app).get('/whoami').set('Authorization', `Bearer ${token}`)

    expect(lines.map((line) => line.msg)).toEqual(tokens.slice(1).map(() => 'auth.rejected'))
    const logged = JSON.stringify(lines)
    for (const part of tokens.flatMap((token) => token.split('.'))) expect(logged).not.toContain(part)
  })
})
