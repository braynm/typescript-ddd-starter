import { Result, TaggedError } from 'better-result'
import type { Logger } from '@/shared/ports'

export class Unhealthy extends TaggedError('Unhealthy')<{
  check: string
  cause: unknown
  message: string
}> {}

export type HealthReport = { ok: true } | { ok: false; failed: string[] }

export type HealthOptions = { log: Logger; timeoutMs?: number }

const withTimeout = async <T>(promise: Promise<T>, ms: number): Promise<T> => {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

// A check that hangs must fail too: a health endpoint that hangs tells the load balancer nothing.
export const makeHealth =
  (checks: Record<string, () => Promise<unknown>>, { log, timeoutMs = 2_000 }: HealthOptions) =>
  async (): Promise<HealthReport> => {
    const results = await Promise.all(
      Object.entries(checks).map(([check, run]) =>
        Result.tryPromise({
          try: () => withTimeout(run(), timeoutMs),
          catch: (cause) => new Unhealthy({ check, cause, message: `${check} is unhealthy` })
        })
      )
    )
    const [, failed] = Result.partition(results)
    // The 503 body names only the check, so the log line carries the reason.
    for (const { check, cause } of failed) log.warn('health.check_failed', { check, cause })
    return failed.length === 0 ? { ok: true } : { ok: false, failed: failed.map((f) => f.check) }
  }
