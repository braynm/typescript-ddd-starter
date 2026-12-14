import { describe, expect, it } from 'vitest'
import { failure, success } from './envelope'

describe('the envelope', () => {
  it('wraps a result in data', () => {
    expect(success([1, 2])).toStrictEqual({ data: [1, 2] })
  })

  it("wraps a failure in error, with the error's tag as code", () => {
    expect(failure('OrderNotFound', 'Order 1 not found')).toStrictEqual({
      error: { code: 'OrderNotFound', message: 'Order 1 not found' }
    })
  })

  it('adds the fields a request got wrong, when there are any', () => {
    const fields = [{ path: 'reference', message: 'Too small' }]

    expect(failure('ValidationError', 'Invalid input', fields)).toStrictEqual({
      error: { code: 'ValidationError', message: 'Invalid input', fields }
    })
  })
})
