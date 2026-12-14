import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeHealth, type HealthReport } from './health'
import { makeConsoleLogger } from '@/shared/logger'

// A logger whose lines land in an array
const capture = () => {
  const lines: unknown[] = []
  const log = makeConsoleLogger({ level: 'debug', write: (line) => lines.push(JSON.parse(line)) })
  return { log, lines }
}
const { log } = capture()

afterEach(() => {
  vi.useRealTimers()
})

describe('makeHealth', () => {
  it('is ok when there are no checks', async () => {
    expect(await makeHealth({}, { log })()).toEqual({ ok: true })
  })

  it('is ok when every check passes', async () => {
    const health = makeHealth({ database: () => Promise.resolve('pong'), cache: () => Promise.resolve() }, { log })
    expect(await health()).toEqual({ ok: true })
  })

  it('names every check that throws, rejects, or hangs, and logs why each failed', async () => {
    vi.useFakeTimers()
    const { log, lines } = capture()
    const health = makeHealth(
      {
        database: () => Promise.resolve(),
        payments: () => {
          throw new Error('boom')
        },
        cache: () => Promise.reject(new Error('connection refused')),
        search: () => new Promise(() => {})
      },
      { log, timeoutMs: 2_000 }
    )

    const report = health()
    await vi.advanceTimersByTimeAsync(2_000)

    expect(await report).toEqual({ ok: false, failed: ['payments', 'cache', 'search'] })
    expect(lines).toMatchObject([
      { level: 'warn', msg: 'health.check_failed', check: 'payments', cause: { message: 'boom' } },
      { level: 'warn', msg: 'health.check_failed', check: 'cache', cause: { message: 'connection refused' } },
      { level: 'warn', msg: 'health.check_failed', check: 'search', cause: { message: 'timed out after 2000 ms' } }
    ])
  })

  it('runs checks in parallel, so two hanging checks cost one timeout, not two', async () => {
    vi.useFakeTimers()
    const hang = () => new Promise(() => {})
    let report: HealthReport | undefined
    void makeHealth({ search: hang, cache: hang }, { log, timeoutMs: 2_000 })().then((r) => {
      report = r
    })

    await vi.advanceTimersByTimeAsync(2_000)

    expect(report).toEqual({ ok: false, failed: ['search', 'cache'] })
  })

  it('leaves no timer running once every check has answered', async () => {
    vi.useFakeTimers()
    await makeHealth({ database: () => Promise.resolve() }, { log, timeoutMs: 2_000 })()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('passes a slow check that answers inside the timeout', async () => {
    vi.useFakeTimers()
    const health = makeHealth(
      { database: () => new Promise((resolve) => setTimeout(resolve, 1_999)) },
      { log, timeoutMs: 2_000 }
    )

    const report = health()
    await vi.advanceTimersByTimeAsync(2_000)

    expect(await report).toEqual({ ok: true })
  })
})
