import { Result } from 'better-result'
import { sql } from 'drizzle-orm'
import type { Db } from './client'
import { dbError, type DbError } from './query'

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

// Repositories take a Conn, so the same code runs on the pool or inside a transaction.
export type Conn = Db | Tx

export type WithTx = <T, E>(work: (tx: Tx) => Promise<Result<T, E>>) => Promise<Result<T, E | DbError>>

// Carries an Err out of the transaction callback. Only withTransaction throws it.
class RollbackSignal extends Error {
  readonly error: unknown
  constructor(error: unknown) {
    super('rollback')
    this.error = error
  }
}

// Drizzle rolls back only when the callback throws. So an Err from `work` is thrown as a
// RollbackSignal, which rolls back, and handed back unchanged outside. Ok commits.
// On a Tx this opens a savepoint, so a repository can call it without knowing whether it is already in a transaction.
export const withTransaction =
  (conn: Conn): WithTx =>
  <T, E>(work: (tx: Tx) => Promise<Result<T, E>>) =>
    Result.tryPromise({
      try: () =>
        conn.transaction(async (tx) => {
          const result = await work(tx)
          if (result.isErr()) throw new RollbackSignal(result.error)
          // If a statement inside work failed, Postgres has aborted the transaction, and COMMIT
          // would quietly roll back. This query fails in that state, so the caller gets DbError
          // instead of an Ok whose writes are gone.
          await tx.execute(sql`select 1`)
          return result.value
        }),
      // RollbackSignal only ever carries work's E, so the cast is safe.
      catch: (cause) => (cause instanceof RollbackSignal ? (cause.error as E) : dbError('transaction', cause))
    })
