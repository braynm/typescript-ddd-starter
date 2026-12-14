import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import { relations } from './relations'
import type { Logger } from '@/shared/ports'

export type PoolOptions = { url: string; max: number; log: Logger }

export const makePool = ({ url, max, log }: PoolOptions): Pool => {
  // By default pg waits forever for a free connection. Fail after 5 s instead.
  const pool = new Pool({ connectionString: url, max, connectionTimeoutMillis: 5_000 })
  // An idle connection can drop, for example when Postgres restarts. Node treats an
  // 'error' event with no listener as fatal, so without this the app would crash.
  pool.on('error', (error) => log.error('db.pool_error', { cause: error }))
  return pool
}

export const makeDb = (pool: Pool) => drizzle({ client: pool, relations })
export type Db = ReturnType<typeof makeDb>
