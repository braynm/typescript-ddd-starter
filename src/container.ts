import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import type { Config } from './config'
import { makeHealth } from './health'
import { createLifecycle } from './lifecycle'
import type { UseCaseDeps } from './use-cases'
import { makeProductRepo } from '@/modules/catalog/infra/product-repo.drizzle'
import { makeOrderRepo } from '@/modules/order/infra/order-repo.drizzle'
import { loadPrincipal } from '@/shared/access/load-principal'
import { makeVerifyToken } from '@/shared/access/verify-token'
import { makeDb, makePool } from '@/shared/db/client'
import { makeConsoleLogger } from '@/shared/logger'
import type { Clock, Ids } from '@/shared/ports'

// The one place that knows which real adapter stands behind each port, and what must be stopped at shutdown.
// It holds resources and adapters only. The use cases are built from them in use-cases.ts.
// Everything here is built once, at boot, and shared by every request.
export const createContainer = (config: Config) => {
  const lifecycle = createLifecycle()

  const log = makeConsoleLogger({ level: config.LOG_LEVEL })
  const pool = lifecycle.register(
    'postgres pool',
    makePool({ url: config.DATABASE_URL, max: config.DATABASE_POOL_MAX, log }),
    (p) => p.end()
  )
  const db = makeDb(pool)
  const clock: Clock = { now: () => new Date() }
  const ids: Ids = { next: () => randomUUID() }

  // The real adapter behind each port: one line per repository.
  // A missing one fails to compile here, because UseCaseDeps lists what every module's use cases need.
  const deps: UseCaseDeps = {
    orders: makeOrderRepo(db),
    products: makeProductRepo(db),
    clock,
    ids
  }

  return {
    log,
    // app.ts builds the use cases on these. A test hands it fakes instead (test/app.ts).
    deps,
    health: makeHealth({ database: () => db.execute(sql`select 1`) }, { log }),
    // Says who sent a request, from its token. app.ts puts it in front of every route under /api.
    loadPrincipal: loadPrincipal({
      verifyToken: makeVerifyToken({
        secret: config.JWT_SECRET,
        issuer: config.JWT_ISSUER,
        audience: config.JWT_AUDIENCE,
        maxAgeSeconds: config.JWT_MAX_AGE_SECONDS,
        clock
      })
    }),
    stop: lifecycle.stopAll
  }
}

export type Container = ReturnType<typeof createContainer>
