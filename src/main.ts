import { createApp } from './app'
import { loadConfig } from './config'
import { createContainer } from './container'
import { makeShutdown } from './shutdown'
import { gracefulClose } from '@/shared/http/graceful-close'

const config = loadConfig(process.env)
const container = createContainer(config)
const { log } = container

const server = createApp(container).listen(config.PORT, (error) => {
  if (error) {
    log.error('server.failed', { cause: error })
    process.exit(1)
  }
  log.info('server.started', { port: config.PORT })
})

const shutdown = makeShutdown({
  closeServer: gracefulClose(server),
  stop: container.stop,
  log,
  exit: (code) => process.exit(code)
})

process.on('SIGTERM', () => shutdown('SIGTERM', 0))
process.on('SIGINT', () => shutdown('SIGINT', 0))

// A bug nothing caught. The process may be in a state no code expected, so log it as one JSON line
// like everything else, finish the requests in flight, and exit with 1 so the platform starts a fresh one.
const crash = (kind: string) => (cause: unknown) => {
  log.error('process.crashed', { kind, cause })
  shutdown(kind, 1)
}
process.on('uncaughtException', crash('uncaughtException'))
process.on('unhandledRejection', crash('unhandledRejection'))
