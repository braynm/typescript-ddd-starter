import { describe, expect, it } from 'vitest'
import { ProductId, ProductName } from './values'

describe('ProductId', () => {
  it('accepts a uuid', () => {
    expect(ProductId.safeParse('2c4e6a80-1b3d-4f5a-9c7e-8a0b2c4d6e8f').success).toBe(true)
  })

  it.each(['', '42', 'not-a-uuid', null])('rejects %j', (value) => {
    expect(ProductId.safeParse(value).success).toBe(false)
  })
})

describe('ProductName', () => {
  it('trims the spaces around a name', () => {
    expect(ProductName.parse('  Widget ')).toBe('Widget')
  })

  it('accepts up to 120 characters', () => {
    expect(ProductName.safeParse('x'.repeat(120)).success).toBe(true)
  })

  it.each([
    ['an empty string', ''],
    ['only spaces', '   '],
    ['121 characters', 'x'.repeat(121)],
    ['a NUL byte, which Postgres cannot store', 'Wid\u0000get'],
    ['a number', 7]
  ])('rejects %s', (_label, value) => {
    expect(ProductName.safeParse(value).success).toBe(false)
  })
})
