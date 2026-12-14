import { Result, TaggedError, type Result as ResultT } from 'better-result'
import { z } from 'zod'

export class ValidationError extends TaggedError('ValidationError')<{
  issues: z.ZodError['issues']
  message: string
}> {}

// Zod's safeParse as a Result, so a failed parse joins the same error flow as every other failure
export const parseWith =
  <T extends z.ZodType>(schema: T) =>
  (data: unknown): ResultT<z.output<T>, ValidationError> => {
    const parsed = schema.safeParse(data)
    return parsed.success
      ? Result.ok(parsed.data)
      : Result.err(
          new ValidationError({
            issues: parsed.error.issues,
            message: z.prettifyError(parsed.error)
          })
        )
  }
