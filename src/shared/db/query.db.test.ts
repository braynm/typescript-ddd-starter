import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { makeTestDb } from '../../../test/db/test-db'
import type { Db } from './client'
import { query } from './query'
import { makeConsoleLogger } from '@/shared/logger'
import { expectErr, expectOk } from '@/shared/result/testing'

let db: Db
// A no-op until beforeAll succeeds, so a failed beforeAll reports its own error, not one from afterAll
let close = (): Promise<void> => Promise.resolve()

beforeAll(async () => {
  const testDb = await makeTestDb()
  db = testDb.db
  close = testDb.close
  // Small tables with one constraint of each kind, so every violation is easy to trigger
  await db.execute(sql`
    CREATE TABLE probe_parent (id int PRIMARY KEY);
    CREATE TABLE probe_child (
      id int PRIMARY KEY,
      parent_id int REFERENCES probe_parent (id) ON DELETE RESTRICT,
      email text UNIQUE,
      qty int CONSTRAINT qty_not_negative CHECK (qty >= 0)
    );
    INSERT INTO probe_parent VALUES (1);
    INSERT INTO probe_child (id, parent_id, email, qty) VALUES (1, 1, 'ada@example.com', 0);
  `)
})

afterAll(async () => {
  await close()
})

describe('query', () => {
  it('returns what the database call returns', async () => {
    const found = await query('probe.select', () => db.execute(sql`SELECT email FROM probe_child WHERE id = 1`))

    expect(expectOk(found)).toMatchObject({ rows: [{ email: 'ada@example.com' }] })
  })
})

describe('query classifies what Postgres rejects', () => {
  it('a duplicate value becomes UniqueViolation, naming the constraint', async () => {
    const result = await query('probe.insert', () =>
      db.execute(sql`INSERT INTO probe_child (id, email) VALUES (2, 'ada@example.com')`)
    )
    expect(expectErr(result, 'UniqueViolation').constraint).toBe('probe_child_email_key')
  })

  it('a missing parent becomes ForeignKeyViolation', async () => {
    const result = await query('probe.insert', () =>
      db.execute(sql`INSERT INTO probe_child (id, parent_id) VALUES (3, 999)`)
    )
    expect(expectErr(result, 'ForeignKeyViolation').constraint).toBe('probe_child_parent_id_fkey')
  })

  it('deleting a parent that is still referenced is a ForeignKeyViolation too, under ON DELETE RESTRICT', async () => {
    const result = await query('probe.delete', () => db.execute(sql`DELETE FROM probe_parent WHERE id = 1`))
    expect(expectErr(result, 'ForeignKeyViolation').constraint).toBe('probe_child_parent_id_fkey')
  })

  it('a failed check becomes CheckViolation', async () => {
    const result = await query('probe.insert', () => db.execute(sql`INSERT INTO probe_child (id, qty) VALUES (4, -1)`))
    expect(expectErr(result, 'CheckViolation').constraint).toBe('qty_not_negative')
  })

  it("anything else becomes DbError, whose message carries Postgres's reason", async () => {
    const result = await query('probe.select', () => db.execute(sql`SELECT * FROM no_such_table`))
    const error = expectErr(result, 'DbError')
    expect(error.message).toBe('probe.select failed: relation "no_such_table" does not exist')
    expect(error.cause).toBeInstanceOf(Error)
  })

  it("keeps Postgres's reason when a DbError is logged", async () => {
    const result = await query('probe.select', () => db.execute(sql`SELECT * FROM no_such_table`))
    const lines: string[] = []
    makeConsoleLogger({ level: 'error', write: (line) => lines.push(line) }).error('db.failed', {
      error: expectErr(result, 'DbError')
    })
    // "does not exist" is in Postgres's reason, not in the SQL text
    expect(lines[0]).toContain('does not exist')
  })

  it('never logs the values of a failed query, though Postgres repeats the row in its detail', async () => {
    const email = 'grace@example.com'
    const result = await query('probe.insert', () =>
      db.execute(sql`INSERT INTO probe_child (id, email) VALUES (${null}, ${email})`)
    )
    const error = expectErr(result, 'DbError')
    const lines: string[] = []
    makeConsoleLogger({ level: 'error', write: (line) => lines.push(line) }).error('request.failed', {
      message: error.message,
      cause: error.cause
    })
    expect(lines[0]).toContain('violates not-null constraint')
    expect(lines[0]).not.toContain(email)
  })
})
