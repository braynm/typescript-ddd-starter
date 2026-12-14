import { describe, expect, it } from 'vitest'
import { Money, Sku, isPlainText } from './values'

describe('Sku', () => {
  it.each(['A', 'WIDGET-1', '4711', 'A'.repeat(64)])('accepts %j', (value) => {
    expect(Sku.safeParse(value).success).toBe(true)
  })

  it.each([
    ['an empty string', ''],
    ['lowercase letters', 'widget-1'],
    ['a leading dash', '-WIDGET'],
    ['a space', 'WIDGET 1'],
    ['65 characters', 'A'.repeat(65)]
  ])('rejects %s', (_label, value) => {
    expect(Sku.safeParse(value).success).toBe(false)
  })
})

describe('Money', () => {
  it.each([0, 1, 1250, 1_000_000_000])('accepts %d cents', (value) => {
    expect(Money.safeParse(value).success).toBe(true)
  })

  it.each([-1, 12.5, 1_000_000_001, '1250'])('rejects %j', (value) => {
    expect(Money.safeParse(value).success).toBe(false)
  })
})

describe('isPlainText', () => {
  it.each(['Widget', 'Ünïcödé ✓', 'two words', '😀'])('accepts %j', (text) => {
    expect(isPlainText(text)).toBe(true)
  })

  it.each([
    ['a NUL byte, which Postgres cannot store', 'a\u0000b'],
    ['a line break', 'a\nb'],
    ['a tab', 'a\tb'],
    ['half of a surrogate pair, which Postgres would change', 'a\ud83db']
  ])('rejects %s', (_label, text) => {
    expect(isPlainText(text)).toBe(false)
  })
})
