import { describe, expect, it } from 'vitest'
import { OrderId, OrderReference, Quantity } from './values'

describe('OrderId', () => {
  it('accepts a uuid', () => {
    expect(OrderId.safeParse('5b0c2a51-6f3e-4c8a-9d71-0e2f4b6a8c13').success).toBe(true)
  })

  it.each(['', '42', 'not-a-uuid', 42, null])('rejects %j', (value) => {
    expect(OrderId.safeParse(value).success).toBe(false)
  })
})

describe('OrderReference', () => {
  it('trims the spaces around a reference', () => {
    expect(OrderReference.parse('  PO-1001 ')).toBe('PO-1001')
  })

  it('accepts up to 64 characters', () => {
    expect(OrderReference.safeParse('x'.repeat(64)).success).toBe(true)
  })

  it.each([
    ['an empty string', ''],
    ['only spaces', '   '],
    ['65 characters', 'x'.repeat(65)],
    ['a NUL byte, which Postgres cannot store', 'PO\u00001001'],
    ['a line break inside', 'PO\n1001'],
    ['a number', 1001]
  ])('rejects %s', (_label, value) => {
    expect(OrderReference.safeParse(value).success).toBe(false)
  })
})

describe('Quantity', () => {
  it.each([1, 2, 10_000])('accepts %d', (value) => {
    expect(Quantity.safeParse(value).success).toBe(true)
  })

  it.each([0, -1, 1.5, 10_001, '2', Number.NaN])('rejects %j', (value) => {
    expect(Quantity.safeParse(value).success).toBe(false)
  })
})
