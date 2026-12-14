import { Result } from 'better-result'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { makeTestDb } from '../../../test/db/test-db'
import type { Db } from './client'
import { query } from './query'
import { withTransaction, type Conn } from './transaction'
import { expectErr, expectOk } from '@/shared/result/testing'

let db: Db
// A no-op until beforeAll succeeds, so a failed beforeAll reports its own error, not one from afterAll
let close = (): Promise<void> => Promise.resolve()

beforeAll(async () => {
  const testDb = await makeTestDb()
  db = testDb.db
  close = testDb.close
  await db.execute(sql`CREATE TABLE probe_note (id int PRIMARY KEY, body text NOT NULL)`)
})

beforeEach(async () => {
  await db.execute(sql`TRUNCATE probe_note`)
})

afterAll(async () => {
  await close()
})

const addNote = (conn: Conn, id: number) =>
  query('note.add', () => conn.execute(sql`INSERT INTO probe_note (id, body) VALUES (${id}, 'hello')`))

const noteIds = async () => {
  const { rows } = await db.execute<{ id: number }>(sql`SELECT id FROM probe_note ORDER BY id`)
  return rows.map((row) => row.id)
}

describe('withTransaction', () => {
  it('commits when the work returns Ok', async () => {
    const result = await withTransaction(db)(async (tx) => {
      const first = await addNote(tx, 1)
      if (first.isErr()) return first
      return addNote(tx, 2)
    })

    expect(result.isOk()).toBe(true)
    expect(await noteIds()).toEqual([1, 2])
  })

  it('rolls back everything when the work returns Err, and hands the same Err back', async () => {
    const result = await withTransaction(db)(async (tx) => {
      const first = await addNote(tx, 1)
      if (first.isErr()) return first
      return addNote(tx, 1) // same id: a duplicate key
    })

    expect(expectErr(result, 'UniqueViolation').constraint).toBe('probe_note_pkey')
    expect(await noteIds()).toEqual([])
  })

  it('rolls back on a domain Err too, not only on database failures', async () => {
    const result = await withTransaction(db)(async (tx) => {
      await addNote(tx, 1)
      return Result.err({ _tag: 'OverLimit' as const })
    })

    expect(expectErr(result, 'OverLimit')._tag).toBe('OverLimit')
    expect(await noteIds()).toEqual([])
  })

  it('rolls back and returns DbError when the work throws', async () => {
    // This work never returns an Err. It throws, as a bug would.
    const result = await withTransaction(db)(async (tx): Promise<Result<void, never>> => {
      await addNote(tx, 1)
      throw new Error('bug in the work')
    })

    expect(expectErr(result, 'DbError').message).toBe('transaction failed: bug in the work')
    expect(await noteIds()).toEqual([])
  })

  it('returns DbError, not a false Ok, when the work carries on after a statement failed', async () => {
    const result = await withTransaction(db)(async (tx) => {
      await addNote(tx, 1)
      await addNote(tx, 1) // a duplicate key: Postgres aborts the whole transaction here
      return Result.ok('ignored the duplicate')
    })

    expect(expectErr(result, 'DbError').message).toContain('current transaction is aborted')
    expect(await noteIds()).toEqual([])
  })

  it('passes the Ok value through', async () => {
    const result = await withTransaction(db)(() => Promise.resolve(Result.ok(42)))
    expect(expectOk(result)).toBe(42)
  })

  describe('inside another transaction', () => {
    it('undoes only its own writes when it returns Err, so the outer work can carry on and commit', async () => {
      const result = await withTransaction(db)(async (outer) => {
        await addNote(outer, 1)
        const inner = await withTransaction(outer)(async (tx) => {
          await addNote(tx, 2)
          return Result.err({ _tag: 'OverLimit' as const })
        })
        expectErr(inner, 'OverLimit')
        return addNote(outer, 3)
      })

      expect(result.isOk()).toBe(true)
      expect(await noteIds()).toEqual([1, 3])
    })

    it('loses its writes too when the outer work then returns Err', async () => {
      const result = await withTransaction(db)(async (outer) => {
        expectOk(await withTransaction(outer)((tx) => addNote(tx, 1)))
        return Result.err({ _tag: 'OverLimit' as const })
      })

      expectErr(result, 'OverLimit')
      expect(await noteIds()).toEqual([])
    })
  })
})
