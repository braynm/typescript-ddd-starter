import { describe, expect, it } from 'vitest'
import { makeConsoleLogger, type LogLevel } from './logger'

// A logger whose lines land in an array instead of the console
const capture = (level: LogLevel, redact?: RegExp) => {
  const lines: unknown[] = []
  const log = makeConsoleLogger({ level, redact, write: (line) => lines.push(JSON.parse(line)) })
  return { log, lines }
}

describe('makeConsoleLogger', () => {
  it('writes one JSON object per line, with the data merged in', () => {
    const { log, lines } = capture('info')
    log.info('server.started', { port: 3000 })
    expect(lines).toEqual([{ level: 'info', msg: 'server.started', port: 3000 }])
  })

  it('keeps its own level and msg when the data has keys of the same name', () => {
    const { log, lines } = capture('info')
    log.error('payment.failed', { level: 'debug', msg: 'nothing to see' })
    expect(lines).toEqual([{ level: 'error', msg: 'payment.failed' }])
  })

  it('redacts every matching key, even when the pattern has the g flag', () => {
    const { log, lines } = capture('info', /email/gi)
    log.info('customer.added', { email: 'ada@example.com', emailBackup: 'grace@example.com' })
    expect(lines).toEqual([
      { level: 'info', msg: 'customer.added', email: '**redacted**', emailBackup: '**redacted**' }
    ])
  })

  it('skips lines below the configured level', () => {
    const { log, lines } = capture('warn')
    log.debug('a')
    log.info('b')
    log.warn('c')
    log.error('d')
    expect(lines).toEqual([
      { level: 'warn', msg: 'c' },
      { level: 'error', msg: 'd' }
    ])
  })

  it('child adds its bindings to every line, and the parent stays unchanged', () => {
    const { log, lines } = capture('info')
    const requestLog = log.child({ requestId: 'r1' })
    requestLog.child({ userId: 'u1' }).info('order.opened')
    log.info('no.bindings')
    expect(lines).toEqual([
      { level: 'info', msg: 'order.opened', requestId: 'r1', userId: 'u1' },
      { level: 'info', msg: 'no.bindings' }
    ])
  })

  it("keeps an Error's own fields and its cause, such as the code of a pg error", () => {
    const { log, lines } = capture('error')
    const duplicate = Object.assign(new Error('duplicate key value'), { code: '23505' })
    log.error('db.failed', { error: new Error('insert failed', { cause: duplicate }) })
    expect(lines).toMatchObject([
      { error: { message: 'insert failed', cause: { message: 'duplicate key value', code: '23505' } } }
    ])
  })

  it('never throws, even for data JSON cannot encode', () => {
    const { log, lines } = capture('info')
    const loop: Record<string, unknown> = {}
    loop.self = loop
    expect(() => log.info('weird.data', { loop, big: 10n })).not.toThrow()
    expect(lines).toMatchObject([{ level: 'info', msg: 'weird.data', logError: expect.any(String) as unknown }])
  })

  it('writes **redacted** for the value of a sensitive key, at any depth and in any case', () => {
    const { log, lines } = capture('info')
    log.info('request.seen', {
      requestId: 'r1',
      authorization: 'Bearer abc.def.ghi',
      headers: { Cookie: 'sid=1', 'x-auth-token': 't1' },
      config: { JWT_SECRET: 's3cret', DATABASE_PASSWORD: 'pw' },
      order: { id: 'o1', reference: 'PO-1' }
    })
    expect(lines).toEqual([
      {
        level: 'info',
        msg: 'request.seen',
        requestId: 'r1',
        authorization: '**redacted**',
        headers: { Cookie: '**redacted**', 'x-auth-token': '**redacted**' },
        config: { JWT_SECRET: '**redacted**', DATABASE_PASSWORD: '**redacted**' },
        order: { id: 'o1', reference: 'PO-1' }
      }
    ])
  })

  it("redacts a Postgres error's detail by default, which repeats the values of the row that failed", () => {
    const { log, lines } = capture('error')
    const notNull = Object.assign(new Error('null value in column "name" violates not-null constraint'), {
      code: '23502',
      detail: 'Failing row contains (1, ada@example.com, null).'
    })

    log.error('request.failed', { cause: new Error('insert failed', { cause: notNull }) })

    expect(lines).toMatchObject([{ cause: { cause: { code: '23502', detail: '**redacted**' } } }])
    expect(JSON.stringify(lines)).not.toContain('ada@example.com')
  })

  it('redacts by the given pattern instead of the default, in children too', () => {
    const { log, lines } = capture('info', /email|detail/i)
    const notNull = Object.assign(new Error('null value in column "name" violates not-null constraint'), {
      code: '23502',
      detail: 'Failing row contains (1, ada@example.com, null).'
    })

    log.child({ requestId: 'r1' }).error('request.failed', {
      user: { email: 'ada@example.com' },
      token: 'kept, because the pattern replaces the default',
      cause: new Error('insert failed', { cause: notNull })
    })

    expect(lines).toMatchObject([
      {
        requestId: 'r1',
        user: { email: '**redacted**' },
        token: 'kept, because the pattern replaces the default',
        cause: { cause: { code: '23502', detail: '**redacted**' } }
      }
    ])
  })

  it('leaves out a sensitive key that has no value, as it does any other', () => {
    const { log, lines } = capture('info')
    log.info('a', { password: undefined })
    expect(lines).toEqual([{ level: 'info', msg: 'a' }])
  })

  it('keeps the message of an Error', () => {
    const { log, lines } = capture('error')
    log.error('db.failed', { cause: new Error('connection refused') })
    // toMatchObject ignores extra keys, here the stack trace
    expect(lines).toMatchObject([
      { level: 'error', msg: 'db.failed', cause: { name: 'Error', message: 'connection refused' } }
    ])
  })
})
