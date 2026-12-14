import { z } from 'zod'
import { LOG_LEVELS } from '@/shared/logger'

// The JWT_SECRET that the example environment file ships with. Anyone can read it there, so a server
// running on it would accept a token forged by anyone. config.test.ts checks the two stay the same.
export const PLACEHOLDER_JWT_SECRET = 'replace-me-with-a-long-random-secret-of-32-plus-chars'

export const Config = z.object({
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).default(10),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  // Signs and verifies tokens with HS256, which needs a key of at least 256 bits. Never log it.
  JWT_SECRET: z
    .string()
    .min(32)
    .refine(
      (secret) => secret !== PLACEHOLDER_JWT_SECRET,
      'Still the placeholder from the example file. Generate a secret with: openssl rand -base64 48'
    ),
  // Who signs the tokens, and who they are for. A token signed with the same secret by another
  // service, or for another purpose such as a password reset, names someone else and is refused.
  JWT_ISSUER: z.string().min(1),
  JWT_AUDIENCE: z.string().min(1),
  // The oldest token accepted, whatever its exp says. Nothing revokes a token here,
  // so this is the longest a stolen one keeps working. One day unless set.
  JWT_MAX_AGE_SECONDS: z.coerce.number().int().min(60).default(86_400)
})

export type Config = z.infer<typeof Config>

// Reads the whole environment once, at boot. Nothing else in the app touches process.env.
// The error names every bad variable and never prints a value, since a value may be a secret.
export const loadConfig = (env: Record<string, string | undefined>): Config => {
  const parsedEnv = Config.safeParse(env)

  if (parsedEnv.success) {
    return parsedEnv.data
  }

  const lines = parsedEnv.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
  throw new Error(`Invalid configuration:\n${lines.join('\n')}`)
}
