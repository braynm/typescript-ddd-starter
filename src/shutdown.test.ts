import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StopFailed } from './lifecycle'
import { makeShutdown, type ShutdownDeps } from './shutdown'
import { makeConsoleLogger } from '@/shared/logger'

// A shutdown whose steps are recorded in `events`, in the order they happen
const setup = (overrides: Partial<ShutdownDeps> = {}) => {
  const events: string[] = []
  const log = makeConsoleLogger({
    level: 'debug',
    write: (line) => events.push(`log ${(JSON.parse(line) as { msg: string }).msg}`)
  })
  const shutdown = makeShutdown({
    closeServer: () => {
      events.push('server closed')
      return Promise.resolve()
    },
    stop: () => {
      events.push('resources stopped')
      return Promise.resolve([])
    },
    log,
    exit: (code) => events.push(`exit ${code}`),
    deadlineMs: 10_000,
    ...overrides
  })
  return { shutdown, events }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('makeShutdown', () => {
  it('closes the server before it stops the resources, then exits 0 for a signal', async () => {
    const { shutdown, events } = setup()

    shutdown('SIGTERM', 0)
    await vi.runAllTimersAsync()

    expect(events).toEqual([
      'log shutdown.started',
      'server closed',
      'log shutdown.server_closed',
      'resources stopped',
      'log shutdown.finished',
      'exit 0'
    ])
  })

  it('exits 1 after a crash, even when everything stopped cleanly', async () => {
    const { shutdown, events } = setup()

    shutdown('uncaughtException', 1)
    await vi.runAllTimersAsync()

    expect(events.at(-1)).toBe('exit 1')
  })

  it('shuts down once, however many signals arrive', async () => {
    const { shutdown, events } = setup()

    shutdown('SIGINT', 0)
    shutdown('SIGINT', 0)
    shutdown('SIGTERM', 0)
    await vi.runAllTimersAsync()

    expect(events.filter((event) => event === 'server closed')).toHaveLength(1)
    expect(events.filter((event) => event.startsWith('exit'))).toEqual(['exit 0'])
  })

  it('exits 1 and logs each resource that failed to stop', async () => {
    const failed = new StopFailed({ resource: 'postgres pool', cause: new Error('boom'), message: 'Failed to stop' })
    const { shutdown, events } = setup({ stop: () => Promise.resolve([failed]) })

    shutdown('SIGTERM', 0)
    await vi.runAllTimersAsync()

    expect(events).toContain('log shutdown.stop_failed')
    expect(events.at(-1)).toBe('exit 1')
  })

  it('exits 1 at the deadline when a step hangs', async () => {
    const { shutdown, events } = setup({ closeServer: () => new Promise(() => {}) })

    shutdown('SIGTERM', 0)
    await vi.advanceTimersByTimeAsync(9_999)
    expect(events).toEqual(['log shutdown.started'])

    await vi.advanceTimersByTimeAsync(1)
    expect(events).toEqual(['log shutdown.started', 'log shutdown.timed_out', 'exit 1'])
  })

  it('exits 1 when a step throws, without waiting for the deadline', async () => {
    const { shutdown, events } = setup({ stop: () => Promise.reject(new Error('stop threw')) })

    shutdown('SIGTERM', 0)
    await vi.advanceTimersByTimeAsync(0)

    expect(events.slice(-2)).toEqual(['log shutdown.failed', 'exit 1'])
  })
})
