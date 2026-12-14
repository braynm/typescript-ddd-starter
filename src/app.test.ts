import { Panic } from 'better-result'
import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { makeTestApp } from '../test/app'
import type { AppContainer } from './app'
import { NOW } from '../test/builders'
import { bearer } from '../test/tokens'
import { onRequestError } from '@/shared/http/middleware'
import { makeConsoleLogger } from '@/shared/logger'

const setup = (container: Partial<AppContainer> = {}) => makeTestApp({}, container)

const failure = (code: string, message: string) => ({ error: { code, message } })

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

describe('GET /health', () => {
  it('answers 200 when every check passes', async () => {
    const { app } = setup()
    const res = await request(app).get('/health')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ok: true })
  })

  it('answers 503 and names the failed checks', async () => {
    const { app } = setup({ health: () => Promise.resolve({ ok: false, failed: ['database'] }) })
    const res = await request(app).get('/health')
    expect(res.status).toBe(503)
    expect(res.body).toEqual({ ok: false, failed: ['database'] })
  })

  it('stays out of the request log, so a load balancer polling it does not fill the log', async () => {
    const { app, lines } = setup()
    await request(app).get('/health')
    expect(lines).toEqual([])
  })
})

describe('an unknown route', () => {
  it('answers a JSON 404', async () => {
    const { app } = setup()
    const res = await request(app).post('/nope')
    expect(res.status).toBe(404)
    expect(res.type).toBe('application/json')
    expect(res.body).toEqual(failure('NotFound', 'No route for POST /nope'))
  })
})

describe('a path under /api', () => {
  it('asks for a token before saying whether the route exists', async () => {
    const { app } = setup()

    const res = await request(app).get('/api/nope')

    expect(res.status).toBe(401)
  })

  it('answers a JSON 404 for an unknown route, once signed in', async () => {
    const { app } = setup()

    const res = await request(app)
      .get('/api/nope')
      .set('authorization', await bearer(NOW))

    expect(res.status).toBe(404)
    expect(res.body).toEqual(failure('NotFound', 'No route for GET /api/nope'))
  })

  it('answers 400 for a body that is not valid JSON, instead of treating it as a defect', async () => {
    const { app, lines } = setup()

    const res = await request(app)
      .post('/api/nope')
      .set('authorization', await bearer(NOW))
      .set('content-type', 'application/json')
      .send('{"reference":')

    expect(res.status).toBe(400)
    expect(res.body).toMatchObject({ error: { code: 'BadRequest' } })
    expect(lines.map((line) => line.msg)).not.toContain('request.defect')
  })

  it('answers 413 with its own code for a body over the size limit', async () => {
    const { app } = setup()

    const res = await request(app)
      .post('/api/nope')
      .set('authorization', await bearer(NOW))
      .send({ padding: 'x'.repeat(200_000) })

    expect(res.status).toBe(413)
    expect(res.body).toMatchObject({ error: { code: 'PayloadTooLarge' } })
  })
})

describe('a path with broken percent-encoding', () => {
  it('answers 400, instead of treating it as a defect', async () => {
    // Express decodes a path only where a route has a parameter, so this app has one route with an :id
    const app = express()
      .get('/things/:id', (_req, res) => {
        res.json({})
      })
      .use(onRequestError)

    const res = await request(app).get('/things/%E0%A4%A')

    expect(res.status).toBe(400)
    expect(res.body).toMatchObject({ error: { code: 'BadRequest' } })
  })
})

describe('an error with a 4xx status that Express did not make', () => {
  it('is a defect, so its message never reaches the caller', async () => {
    // What an HTTP client inside a use case throws when its upstream refuses the app's own credentials
    const upstream = Object.assign(new Error('Incorrect API key provided: sk-live-123'), { status: 401 })
    const { app, lines } = setup({ health: () => Promise.reject(upstream) })

    const res = await request(app).get('/health')

    expect(res.status).toBe(500)
    expect(res.body).toEqual(failure('InternalError', 'Internal error'))
    expect(lines).toMatchObject([{ level: 'error', msg: 'request.defect', cause: { message: upstream.message } }])
  })
})

describe('the request log', () => {
  it('writes one line per answered request, with its id, method, path, status, and duration', async () => {
    const { app, lines } = setup()

    await request(app)
      .get('/api/nope')
      .set('authorization', await bearer(NOW))
      .set('x-request-id', 'req-1')

    expect(lines).toEqual([
      {
        level: 'info',
        msg: 'request.completed',
        requestId: 'req-1',
        method: 'GET',
        path: '/api/nope',
        status: 404,
        durationMs: expect.any(Number) as number
      }
    ])
  })

  it('leaves the query string out, since it can carry what a user typed', async () => {
    const { app, lines } = setup()

    await request(app).get('/nope?email=ada@example.com')

    expect(lines).toMatchObject([{ msg: 'request.completed', path: '/nope', status: 404 }])
    expect(JSON.stringify(lines)).not.toContain('ada@example.com')
  })

  it('logs a refused request too', async () => {
    const { app, lines } = setup()

    await request(app).get('/api/nope')

    expect(lines.map((line) => [line.msg, line.status])).toEqual([
      ['auth.rejected', undefined],
      ['request.completed', 401]
    ])
  })
})

describe('x-request-id', () => {
  it('echoes the id the client sent', async () => {
    const { app } = setup()
    const res = await request(app).get('/health').set('x-request-id', 'req-abc_123')
    expect(res.get('x-request-id')).toBe('req-abc_123')
  })

  it('makes a fresh id when the client sends none, or one that is not plain', async () => {
    const { app } = setup()
    const none = await request(app).get('/health')
    const odd = await request(app).get('/health').set('x-request-id', 'has spaces and "quotes"')
    expect(none.get('x-request-id')).toMatch(UUID)
    expect(odd.get('x-request-id')).toMatch(UUID)
  })
})

describe('a defect', () => {
  it('answers a generic 500 and logs the original error with the request id', async () => {
    const bug = new TypeError("Cannot read properties of undefined (reading 'rows')")
    const { app, lines } = setup({ health: () => Promise.reject(new Panic({ message: 'callback threw', cause: bug })) })

    const res = await request(app).get('/health').set('x-request-id', 'req-bug')

    expect(res.status).toBe(500)
    expect(res.body).toEqual(failure('InternalError', 'Internal error'))
    expect(lines).toMatchObject([
      {
        level: 'error',
        msg: 'request.defect',
        requestId: 'req-bug',
        method: 'GET',
        path: '/health',
        cause: { name: 'TypeError', message: bug.message }
      }
    ])
  })

  it('still answers JSON when the request scope itself fails, and logs through the app logger', async () => {
    const lines: Record<string, unknown>[] = []
    const log = makeConsoleLogger({
      level: 'debug',
      write: (line) => lines.push(JSON.parse(line) as Record<string, unknown>)
    })
    const { app } = setup({
      log: {
        ...log,
        child: () => {
          throw new Error('could not build the request scope')
        }
      }
    })

    const res = await request(app).get('/health').set('x-request-id', 'req-early')

    expect(res.status).toBe(500)
    expect(res.body).toEqual(failure('InternalError', 'Internal error'))
    expect(lines).toMatchObject([
      {
        level: 'error',
        msg: 'request.defect',
        requestId: 'req-early',
        cause: { message: 'could not build the request scope' }
      }
    ])
  })
})
