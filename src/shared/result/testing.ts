import type { Result } from 'better-result'

// Test helpers. Never compare a tagged error with toEqual: Vitest iterates it and panics.
// Check _tag and fields instead, which is what expectErr returns for.

export const expectOk = <T, E>(r: Result<T, E>): T => {
  if (r.status === 'error') throw new Error(`Expected Ok, got Err: ${JSON.stringify(r.error)}`)
  return r.value
}

// tag must be one of E's tags, so a typo is a compile error.
// The return type narrows to that exact error class.
export const expectErr = <T, E extends { readonly _tag: string }, Tag extends E['_tag']>(
  r: Result<T, E>,
  tag: Tag
): Extract<E, { _tag: Tag }> => {
  if (r.status === 'ok') throw new Error(`Expected Err(${tag}), got Ok`)
  if (r.error._tag !== tag) throw new Error(`Expected Err(${tag}), got Err(${r.error._tag})`)
  return r.error as Extract<E, { _tag: Tag }>
}
