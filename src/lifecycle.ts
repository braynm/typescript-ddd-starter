import { Result, TaggedError } from 'better-result'

export class StopFailed extends TaggedError('StopFailed')<{
  resource: string
  cause: unknown
  message: string
}> {}

export const createLifecycle = () => {
  const stoppers: { name: string; stop: () => Promise<void> | void }[] = []

  return {
    register: <T>(name: string, resource: T, stop: (resource: T) => Promise<void> | void): T => {
      stoppers.push({ name, stop: () => stop(resource) })
      return resource
    },

    stopAll: async (): Promise<StopFailed[]> => {
      const results = []
      // splice(0) empties the list, so a second stopAll stops nothing.
      // reverse() stops the newest first, because it may use an older resource.
      for (const { name, stop } of stoppers.splice(0).reverse()) {
        results.push(
          await Result.tryPromise({
            try: async () => stop(),
            catch: (cause) => new StopFailed({ resource: name, cause, message: `Failed to stop ${name}` })
          })
        )
      }
      return Result.partition(results)[1]
    }
  }
}
