import { createApp, type AppContainer } from '@/app'
import { loadPrincipal } from '@/shared/access/load-principal'
import { makeVerifyToken } from '@/shared/access/verify-token'
import { makeConsoleLogger } from '@/shared/logger'
import type { UseCaseDeps } from '@/use-cases'
import { NOW, testUuid } from './builders'
import { makeFakeOrderRepo, makeFakeProductRepo } from './fakes'
import { TEST_TOKEN_RULES } from './tokens'

// The whole app on fakes, with the clock at NOW, so tokens signed at NOW are fresh.
// createApp builds the real use cases on these fakes, so the modules are wired to each other as in production.
// Its log lines land in lines. deps replaces single adapters, and container replaces whole parts of the container.
export const makeTestApp = (deps: Partial<UseCaseDeps> = {}, container: Partial<AppContainer> = {}) => {
  const lines: Record<string, unknown>[] = []
  const log = makeConsoleLogger({
    level: 'debug',
    write: (line) => lines.push(JSON.parse(line) as Record<string, unknown>)
  })
  const clock = { now: () => NOW }
  let id = 0
  const app = createApp({
    log,
    health: () => Promise.resolve({ ok: true }),
    loadPrincipal: loadPrincipal({ verifyToken: makeVerifyToken({ ...TEST_TOKEN_RULES, clock }) }),
    deps: {
      orders: makeFakeOrderRepo(),
      products: makeFakeProductRepo(),
      clock,
      // Real uuids in a fixed order, so the brands accept them and tests know which id comes next
      ids: { next: () => testUuid(++id) },
      ...deps
    },
    ...container
  })
  return { app, lines }
}
