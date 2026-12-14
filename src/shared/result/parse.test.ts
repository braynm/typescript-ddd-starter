import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { parseWith } from './parse'
import { expectErr, expectOk } from './testing'

const Signup = z.strictObject({
  email: z.email().toLowerCase(),
  name: z.string().trim().min(1)
})
const parseSignup = parseWith(Signup)

describe('parseWith', () => {
  it('returns Ok with the parsed output', () => {
    const signup = expectOk(parseSignup({ email: 'Ada@Example.com', name: ' Ada ' }))
    expect(signup).toEqual({ email: 'ada@example.com', name: 'Ada' })
  })

  it('returns Err(ValidationError) with every issue, not just the first', () => {
    const error = expectErr(parseSignup({ email: 'nope', name: '', admin: true }), 'ValidationError')
    expect(error.issues).toHaveLength(3)
  })

  it('puts the failing fields in the message', () => {
    const error = expectErr(parseSignup({ email: 'nope', name: 'Ada' }), 'ValidationError')
    expect(error.message).toContain('email')
  })

  it.each([undefined, null, 42, 'text', []])('never throws, even for %j', (input) => {
    expect(parseSignup(input).isErr()).toBe(true)
  })

  it('rejects a misspelled tag at compile time', () => {
    const result = parseSignup({})
    // @ts-expect-error 'Nope' is not a tag this Result can hold
    expect(() => expectErr(result, 'Nope')).toThrow('Expected Err(Nope), got Err(ValidationError)')
  })
})
