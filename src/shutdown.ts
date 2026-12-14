import type { StopFailed } from './lifecycle'
import type { Logger } from '@/shared/ports'

export type ShutdownDeps = Readonly<{
  // Stops taking requests, and resolves when the ones in flight have finished
  closeServer: () => Promise<void>
  // Releases the container's resources, and returns the ones that failed to stop
  stop: () => Promise<StopFailed[]>
  log: Logger
  exit: (code: number) => void
  deadlineMs?: number
}>

// The order of a shutdown: stop taking requests, let the ones in flight finish, then release resources.
// Releasing first would fail the requests that are still using the database.
// Returns the function to call for a signal or a crash. Only its first call does anything, because
// Ctrl-C reaches every process in the group, and pnpm and tsx pass it on too, so one signal can arrive several times.
export const makeShutdown = ({ closeServer, stop, log, exit, deadlineMs = 10_000 }: ShutdownDeps) => {
  const shutdown = async (reason: string, exitCode: 0 | 1) => {
    log.info('shutdown.started', { reason })
    // If anything hangs, exit anyway
    const deadline = setTimeout(() => {
      log.error('shutdown.timed_out', { afterMs: deadlineMs })
      exit(1)
    }, deadlineMs)

    try {
      await closeServer()
      log.info('shutdown.server_closed')
      const failures = await stop()
      for (const { resource, cause } of failures) log.error('shutdown.stop_failed', { resource, cause })
      log.info('shutdown.finished', { failures: failures.length })
      clearTimeout(deadline)
      exit(failures.length === 0 ? exitCode : 1)
    } catch (cause) {
      log.error('shutdown.failed', { cause })
      clearTimeout(deadline)
      exit(1)
    }
  }

  let shuttingDown = false
  return (reason: string, exitCode: 0 | 1): void => {
    if (shuttingDown) return
    shuttingDown = true
    void shutdown(reason, exitCode)
  }
}
