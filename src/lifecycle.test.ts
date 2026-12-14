import { describe, expect, it } from 'vitest'
import { createLifecycle } from './lifecycle'

describe('createLifecycle', () => {
  it('register hands back the resource it was given', () => {
    const lifecycle = createLifecycle()
    const pool = { end: () => {} }
    expect(lifecycle.register('pool', pool, (p) => p.end())).toBe(pool)
  })

  it('stops resources newest first', async () => {
    const lifecycle = createLifecycle()
    const stopped: string[] = []
    for (const name of ['database', 'cache', 'http client']) {
      lifecycle.register(name, name, (n) => {
        stopped.push(n)
      })
    }
    expect(await lifecycle.stopAll()).toEqual([])
    expect(stopped).toEqual(['http client', 'cache', 'database'])
  })

  it('keeps stopping after a failure, and reports every failure', async () => {
    const lifecycle = createLifecycle()
    const stopped: string[] = []
    lifecycle.register('database', null, () => {
      stopped.push('database')
    })
    lifecycle.register('cache', null, () => {
      throw new Error('socket closed')
    })
    lifecycle.register('queue', null, () => Promise.reject(new Error('timed out')))

    const failures = await lifecycle.stopAll()

    expect(stopped).toEqual(['database'])
    expect(failures.map((f) => [f._tag, f.resource, f.message])).toEqual([
      ['StopFailed', 'queue', 'Failed to stop queue'],
      ['StopFailed', 'cache', 'Failed to stop cache']
    ])
  })

  it('stops each resource once, even when two signals call stopAll together', async () => {
    const lifecycle = createLifecycle()
    let stops = 0
    lifecycle.register('pool', null, () => {
      stops += 1
    })
    await Promise.all([lifecycle.stopAll(), lifecycle.stopAll()])
    await lifecycle.stopAll()
    expect(stops).toBe(1)
  })
})
