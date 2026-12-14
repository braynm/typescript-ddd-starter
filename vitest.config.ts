import { configDefaults, defineConfig } from 'vitest/config'

// Two projects. "unit" needs nothing. "db" runs *.db.test.ts files against a real Postgres
// in Docker. `pnpm test` runs both, and `pnpm test:unit` works without Docker.
export default defineConfig({
  resolve: {
    tsconfigPaths: true
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
          exclude: [...configDefaults.exclude, '**/*.db.test.ts']
        }
      },
      {
        extends: true,
        test: {
          name: 'db',
          include: ['src/**/*.db.test.ts', 'test/**/*.db.test.ts'],
          globalSetup: ['test/db/global-setup.ts'],
          // Copying the template database for a test file can take a few seconds on a busy machine.
          hookTimeout: 30_000
        }
      }
    ]
  }
})
