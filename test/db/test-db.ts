import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { inject } from 'vitest'
import { TEMPLATE_DATABASE, withDatabase } from './context'
import { makeDb, makePool } from '@/shared/db/client'
import { makeConsoleLogger } from '@/shared/logger'

// A fresh, migrated database for one test file. Call it in beforeAll and close it in afterAll.
// Each file gets its own copy, so files can run in parallel without seeing each other's rows.
export const makeTestDb = async () => {
  const serverUrl = inject('databaseUrl')
  const name = `test_${randomUUID().replaceAll('-', '')}`

  const admin = new Client({ connectionString: serverUrl })
  await admin.connect()
  try {
    await admin.query(`CREATE DATABASE ${name} TEMPLATE ${TEMPLATE_DATABASE}`)
  } finally {
    await admin.end()
  }

  const log = makeConsoleLogger({ level: 'error', write: () => {} })
  const url = withDatabase(serverUrl, name)
  const pool = makePool({ url, max: 4, log })
  return { db: makeDb(pool), url, close: () => pool.end() }
}
