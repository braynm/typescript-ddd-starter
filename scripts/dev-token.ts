import { SignJWT } from 'jose'
import { loadConfig } from '../src/config'
import { OrganizationId, UserId } from '../src/shared/ids'

// Prints a token for local development, valid for one hour: pnpm token [userId] [organizationId]
// The starter has no login. A real app gets its tokens from an identity provider, or signs them in a login use case.
const DEMO_USER = '3f6a8c1e-5b7d-4e9f-a1c3-5e7b9d1f3a5c'
const DEMO_ORGANIZATION = 'a1c3e5f7-1b3d-4f5a-8c7e-9a1b3c5d7e9f'

// The same settings the server reads, so the token printed here is one the server accepts
const config = loadConfig(process.env)
const sub = UserId.parse(process.argv[2] ?? DEMO_USER)
const org = OrganizationId.parse(process.argv[3] ?? DEMO_ORGANIZATION)

const token = await new SignJWT({ org })
  .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
  .setSubject(sub)
  .setIssuer(config.JWT_ISSUER)
  .setAudience(config.JWT_AUDIENCE)
  .setIssuedAt()
  .setExpirationTime('1h')
  .sign(new TextEncoder().encode(config.JWT_SECRET))

console.log(token)
