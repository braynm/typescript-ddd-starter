import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { OrganizationId, UserId } from './ids'

describe.each([
  ['UserId', UserId],
  ['OrganizationId', OrganizationId]
] as const)('%s', (_name, Id) => {
  it('accepts a v4 uuid and keeps it unchanged', () => {
    const id = randomUUID()
    expect(Id.parse(id)).toBe(id)
  })

  // z.uuid() is strict: the third uuid has no valid version digit
  it.each(['', 'not-a-uuid', '00000000-0000-0000-0000-000000000001', 42])('rejects %j', (value) => {
    expect(Id.safeParse(value).success).toBe(false)
  })
})

// The real checks here are the @ts-expect-error lines, which pnpm typecheck verifies:
// if a line stops being an error, tsc fails with "Unused '@ts-expect-error' directive".
it('keeps each id its own type', () => {
  const userId = UserId.parse(randomUUID())
  // @ts-expect-error a UserId is not an OrganizationId
  const organizationId: OrganizationId = userId
  // @ts-expect-error a plain string is not a UserId, it has to go through UserId.parse
  const unchecked: UserId = randomUUID()
  expect([organizationId, unchecked]).toHaveLength(2)
})
