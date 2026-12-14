import { TaggedError } from 'better-result'

export class CorruptRecord extends TaggedError('CorruptRecord')<{
  table: string
  id: string
  message: string
}> {}
