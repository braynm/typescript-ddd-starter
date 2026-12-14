import express from 'express'
import type { Container } from './container'
import { productRoutes } from '@/modules/catalog/http/routes'
import { orderRoutes } from '@/modules/order/http/routes'
import { authenticated } from '@/shared/http/authenticated'
import { notFound, onDefect, onRequestError, requestLog, requestScope } from '@/shared/http/middleware'
import { makeUseCases } from './use-cases'

// What the app needs from the container. Tests build this on fakes (test/app.ts).
export type AppContainer = Pick<Container, 'log' | 'health' | 'loadPrincipal' | 'deps'>

export const createApp = (container: AppContainer) => {
  // Built here, not in the container, so swapping an adapter is all a test needs to run the real use cases.
  const useCases = makeUseCases(container.deps)

  const app = express()
  app.disable('x-powered-by')
  app.use(requestScope(container.log))

  // Before requestLog, so a load balancer's polling stays out of the log
  app.get('/health', async (_req, res) => {
    const report = await container.health()
    res.status(report.ok ? 200 : 503).json(report)
  })

  app.use(requestLog)

  // Every route under /api needs a token, checked before the body is read. One line per module.
  const api = express
    .Router()
    .use(authenticated(container.loadPrincipal), express.json())
    .use('/products', productRoutes(useCases.catalog))
    .use('/orders', orderRoutes(useCases.orders))
  app.use('/api', api)

  app.use(notFound)
  app.use(onRequestError)
  app.use(onDefect(container.log))
  return app
}
