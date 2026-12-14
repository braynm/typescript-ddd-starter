import { Result, TaggedError } from 'better-result'

export class UniqueViolation extends TaggedError('UniqueViolation')<{ constraint: string; message: string }> {}
export class ForeignKeyViolation extends TaggedError('ForeignKeyViolation')<{ constraint: string; message: string }> {}
export class CheckViolation extends TaggedError('CheckViolation')<{ constraint: string; message: string }> {}
export class DbError extends TaggedError('DbError')<{ cause: unknown; message: string }> {}

export type DbFailure = UniqueViolation | ForeignKeyViolation | CheckViolation | DbError

// Drizzle wraps the driver's error in a DrizzleQueryError. Postgres's details sit on its cause.
const pgDetails = (error: unknown): { code?: string; constraint?: string; reason?: string } => {
  const source = error instanceof Error && error.cause !== undefined ? error.cause : error
  if (typeof source !== 'object' || source === null) return {}
  const code = 'code' in source && typeof source.code === 'string' ? source.code : undefined
  return {
    code,
    constraint: 'constraint' in source && typeof source.constraint === 'string' ? source.constraint : undefined,
    // A refused connection has an empty message, but its code says why, such as ECONNREFUSED.
    reason: source instanceof Error && source.message !== '' ? source.message : code
  }
}

// Puts Postgres's reason in the message. A logged DbError keeps its message, but only the
// top of its cause: Drizzle's "Failed query: ...", without the reason underneath.
export const dbError = (op: string, cause: unknown): DbError =>
  new DbError({ cause, message: `${op} failed: ${pgDetails(cause).reason ?? 'unknown reason'}` })

// Codes are Postgres SQLSTATEs: https://www.postgresql.org/docs/17/errcodes-appendix.html
export const classifyDbError =
  (op: string) =>
  (error: unknown): DbFailure => {
    const { code, constraint = 'unknown' } = pgDetails(error)
    switch (code) {
      case '23505':
        return new UniqueViolation({ constraint, message: `${op}: duplicate value (${constraint})` })
      // A missing parent, or deleting a row that is still referenced. Postgres 16 and 17 send
      // 23503 for ON DELETE RESTRICT too, not 23001 (restrict_violation).
      case '23503':
        return new ForeignKeyViolation({
          constraint,
          message: `${op}: related row missing or still referenced (${constraint})`
        })
      case '23514':
        return new CheckViolation({ constraint, message: `${op}: check failed (${constraint})` })
      default:
        return dbError(op, error)
    }
  }

// Runs one database call. A failure comes back as an Err, never as a throw.
export const query = <T>(op: string, run: () => Promise<T>): Promise<Result<T, DbFailure>> =>
  Result.tryPromise({ try: run, catch: classifyDbError(op) })

// For a caller that expects one particular constraint to fail, such as a repository turning it into a domain error
export const isUniqueViolation = (error: DbFailure, constraint: string): error is UniqueViolation =>
  error._tag === 'UniqueViolation' && error.constraint === constraint

// For a caller that expects no violation: an unexpected one is a bug, so treat it as a DbError.
export const asDbError = (error: DbFailure): DbError =>
  error._tag === 'DbError' ? error : new DbError({ cause: error, message: error.message })
