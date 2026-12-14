import { describe, expect, it } from 'vitest'
import { CheckViolation, DbError, UniqueViolation, asDbError, isUniqueViolation } from './query'

describe('isUniqueViolation', () => {
  const unique = new UniqueViolation({ constraint: 'orders_organization_reference_unique', message: 'duplicate' })

  it('is true for a unique violation of the given constraint', () => {
    expect(isUniqueViolation(unique, 'orders_organization_reference_unique')).toBe(true)
  })

  it.each([
    ['a unique violation of another constraint', unique, 'orders_pkey'],
    [
      'another kind of violation',
      new CheckViolation({ constraint: 'orders_organization_reference_unique', message: 'check' }),
      'orders_organization_reference_unique'
    ],
    [
      'a plain DbError',
      new DbError({ cause: new Error('down'), message: 'down' }),
      'orders_organization_reference_unique'
    ]
  ])('is false for %s', (_label, error, constraint) => {
    expect(isUniqueViolation(error, constraint)).toBe(false)
  })
})

describe('asDbError', () => {
  it('returns a DbError unchanged', () => {
    const down = new DbError({ cause: new Error('down'), message: 'down' })

    expect(asDbError(down)).toBe(down)
  })

  it('wraps a violation nobody expected in a DbError, keeping it as the cause', () => {
    const unique = new UniqueViolation({ constraint: 'orders_pkey', message: 'orders.insert: duplicate value' })

    const error = asDbError(unique)

    expect(error._tag).toBe('DbError')
    expect(error.message).toBe('orders.insert: duplicate value')
    expect(error.cause).toBe(unique)
  })
})
