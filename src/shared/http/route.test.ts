import { Result, TaggedError } from 'better-result'
import express, { type RequestHandler } from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { onDefect, requestScope } from './middleware'
import { SHARED_STATUS, route } from './route'
import type { Principal } from '@/shared/access/principal'
import { CorruptRecord } from '@/shared/db/corrupt-record'
import { DbError } from '@/shared/db/query'
import { makeConsoleLogger } from '@/shared/logger'
import { parseWith } from '@/shared/result/parse'
import { ADA_AT_ACME } from '../../../test/builders'

class Missing extends TaggedError('Missing')<{ message: string }> {}
class Clash extends TaggedError('Clash')<{ message: string }> {}

const STATUS = { ...SHARED_STATUS, Missing: 404, Clash: 409 }

const Input = z.strictObject({ name: z.string().min(1) })
type Outcome = Result<{ name: string; by: Principal }, Missing | Clash | DbError | CorruptRecord>

// POST /things runs `outcome` for the parsed body. signIn stands in for authenticated(), unless signedIn is false.
const setup = (
  outcome: (name: string, by: Principal) => Outcome,
  { signedIn = true, okStatus }: { signedIn?: boolean; okStatus?: 200 | 201 } = {}
) => {
  const lines: Record<string, unknown>[] = []
  const log = makeConsoleLogger({
    level: 'debug',
    write: (line) => lines.push(JSON.parse(line) as Record<string, unknown>)
  })
  const signIn: RequestHandler = (_req, res, next) => {
    if (signedIn) res.locals.principal = ADA_AT_ACME
    next()
  }
  const app = express()
  app.use(requestScope(log))
  app.use(express.json())
  app.post(
    '/things',
    signIn,
    route(STATUS, {
      parse: (req) => parseWith(Input)(req.body),
      run: (by, input) => Promise.resolve(outcome(input.name, by)),
      toData: (thing) => ({ name: thing.name, userId: thing.by.userId }),
      ...(okStatus === undefined ? {} : { okStatus })
    })
  )
  app.use(onDefect(log))
  return { app, lines }
}

describe('route', () => {
  it("runs the use case for the caller with the parsed input, and answers 200 with toData's shape", async () => {
    const { app } = setup((name, by) => Result.ok({ name, by }))

    const res = await request(app).post('/things').send({ name: 'Ada' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ data: { name: 'Ada', userId: ADA_AT_ACME.userId } })
  })

  it('answers with okStatus instead of 200 when the spec sets it', async () => {
    const { app } = setup((name, by) => Result.ok({ name, by }), { okStatus: 201 })

    const res = await request(app).post('/things').send({ name: 'Ada' })

    expect(res.status).toBe(201)
    expect(res.body).toEqual({ data: { name: 'Ada', userId: ADA_AT_ACME.userId } })
  })

  it('answers 400 with the fields the request got wrong, without running the use case', async () => {
    let ran = false
    const { app } = setup((name, by) => {
      ran = true
      return Result.ok({ name, by })
    })

    const res = await request(app).post('/things').send({ name: '', extra: true })

    expect(res.status).toBe(400)
    expect(res.body).toMatchObject({ error: { code: 'ValidationError', message: 'Invalid input' } })
    const { fields } = (res.body as { error: { fields: { path: string }[] } }).error
    expect(fields.map((field) => field.path)).toEqual(['name', ''])
    expect(ran).toBe(false)
  })

  it.each([
    [new Missing({ message: 'Thing not found' }), 404],
    [new Clash({ message: 'Thing already exists' }), 409]
  ])('answers %o with the status from the table, its tag, and its message', async (error, status) => {
    const { app } = setup(() => Result.err(error))

    const res = await request(app).post('/things').send({ name: 'Ada' })

    expect(res.status).toBe(status)
    expect(res.body).toEqual({ error: { code: error._tag, message: error.message } })
  })

  it('answers a 5xx error with a generic 500, and logs its message and cause instead', async () => {
    const cause = new Error('connection refused')
    const { app, lines } = setup(() => Result.err(new DbError({ cause, message: 'things.insert failed' })))

    const res = await request(app).post('/things').send({ name: 'Ada' })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: { code: 'InternalError', message: 'Internal error' } })
    expect(JSON.stringify(res.body)).not.toContain('things.insert')
    expect(lines).toMatchObject([
      {
        level: 'error',
        msg: 'request.failed',
        error: 'DbError',
        message: 'things.insert failed',
        cause: { message: 'connection refused' }
      }
    ])
  })

  it("logs a 5xx error's own fields too, such as which row is corrupt", async () => {
    const { app, lines } = setup(() =>
      Result.err(new CorruptRecord({ table: 'things', id: 'thing-7', message: 'Too small → at price' }))
    )

    const res = await request(app).post('/things').send({ name: 'Ada' })

    expect(res.status).toBe(500)
    expect(JSON.stringify(res.body)).not.toContain('thing-7')
    expect(lines).toMatchObject([
      { level: 'error', msg: 'request.failed', error: 'CorruptRecord', table: 'things', id: 'thing-7' }
    ])
  })

  it('treats a route without authenticated() in front as a defect: answers 500 and never runs the use case', async () => {
    let ran = false
    const { app, lines } = setup(
      (name, by) => {
        ran = true
        return Result.ok({ name, by })
      },
      { signedIn: false }
    )

    const res = await request(app).post('/things').send({ name: 'Ada' })

    expect(res.status).toBe(500)
    expect(ran).toBe(false)
    expect(lines.map((line) => line.msg)).toEqual(['request.defect'])
    expect(JSON.stringify(lines[0])).toContain('authenticated()')
  })

  it('refuses at compile time a status table that misses an error the use case can return', () => {
    const run = (): Promise<Outcome> => Promise.resolve(Result.err(new Clash({ message: 'x' })))
    const spec = { parse: () => Result.ok({}), run, toData: () => null }

    // pnpm typecheck verifies this line: Clash has no status
    // @ts-expect-error Property 'Clash' is missing
    route({ ...SHARED_STATUS, Missing: 404 }, spec)
  })
})
