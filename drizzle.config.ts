import { existsSync } from 'node:fs'
import { defineConfig } from 'drizzle-kit'

// drizzle-kit does not read the env file itself. A variable that is already set wins over the file.
if (existsSync('.env')) process.loadEnvFile('.env')

// generate reads the schema and writes SQL into drizzle/, without a database. migrate applies it to DATABASE_URL.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/shared/db/schema/index.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' }
})
