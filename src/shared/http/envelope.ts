// A field the request got wrong, for a client to show next to that field
export type FieldError = Readonly<{ path: string; message: string }>

// Every JSON response has one of these two shapes, so a client checks for `error` once.
// code is the error's tag, for a client that wants to branch on it. message is for people.
export type SuccessBody<T> = Readonly<{ data: T }>
export type FailureBody = Readonly<{
  error: Readonly<{ code: string; message: string; fields?: readonly FieldError[] }>
}>

export const success = <T>(data: T): SuccessBody<T> => ({ data })

export const failure = (code: string, message: string, fields?: readonly FieldError[]): FailureBody => ({
  error: { code, message, ...(fields === undefined ? {} : { fields }) }
})
