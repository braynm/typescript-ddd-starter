import { fileURLToPath } from 'node:url'
import { PostgreSqlContainer } from '@testcontainers/postgresql'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Client } from 'pg'
import type { TestProject } from 'vitest/node'
import { TEMPLATE_DATABASE, withDatabase } from './context'

// Runs once per `vitest` run, before any db test file. It starts Postgres, the same image as compose.yaml,
// and applies the migrations in drizzle/ to a template database. Each test file then copies the
// template into a database of its own (see test-db.ts), so the migrations run once, not once per file.
export default async function setup(project: TestProject) {
  const container = await new PostgreSqlContainer('postgres:17-alpine').start()
  const serverUrl = container.getConnectionUri()

  try {
    const admin = new Client({ connectionString: serverUrl })
    await admin.connect()
    await admin.query(`CREATE DATABASE ${TEMPLATE_DATABASE}`)
    await admin.end()

    // Postgres copies a template only while nothing is connected to it, so this client closes before any test starts.
    const template = new Client({ connectionString: withDatabase(serverUrl, TEMPLATE_DATABASE) })
    await template.connect()
    try {
      await migrate(drizzle({ client: template }), {
        migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url))
      })
    } finally {
      await template.end()
    }
  } catch (error) {
    // Vitest never gets the teardown below if setup throws, so stop the container here.
    await container.stop()
    throw error
  }

  project.provide('databaseUrl', serverUrl)

  return async () => {
    await container.stop()
  }
}
