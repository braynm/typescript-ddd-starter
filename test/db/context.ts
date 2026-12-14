// What global-setup.ts hands to db test files, and the helpers both sides use.

declare module 'vitest' {
  export interface ProvidedContext {
    // The test Postgres server, without a specific database
    databaseUrl: string
  }
}

// The database that holds the migrated schema, copied by every test file
export const TEMPLATE_DATABASE = 'app_template'

// The same server URL, pointing at another database on it
export const withDatabase = (serverUrl: string, database: string): string => {
  const url = new URL(serverUrl)
  url.pathname = `/${database}`
  return url.toString()
}
