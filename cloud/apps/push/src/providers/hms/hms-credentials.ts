import { constants, createPrivateKey, sign, type KeyObject } from 'node:crypto'
import { z } from 'zod'

const SERVICE_ACCOUNT_AUDIENCE = 'https://oauth-login.cloud.huawei.com/oauth2/v3/token'
const JWT_LIFETIME_SECONDS = 3600
const AccountSchema = z.object({
  key_id: z.string().trim().min(1),
  sub_account: z.string().trim().min(1),
  private_key: z.string().min(1)
})

export type HmsCredentials = { keyId: string; issuer: string; privateKey: KeyObject }

export function readHmsCredentials(json: string): HmsCredentials {
  try {
    const { key_id, sub_account, private_key } = AccountSchema.parse(JSON.parse(json))
    const privateKey = createPrivateKey(private_key)
    if (privateKey.asymmetricKeyType !== 'rsa' || (privateKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
      throw new Error('Invalid RSA signing key')
    }
    return { keyId: key_id, issuer: sub_account, privateKey }
  } catch {
    throw new Error('ORCA_PUSH_HMS_SERVICE_ACCOUNT must contain an HMS service account with an RSA signing key')
  }
}

export function hmsAuthorization(credentials: HmsCredentials, now: () => number = Date.now): () => string {
  const header = Buffer.from(JSON.stringify({ alg: 'PS256', kid: credentials.keyId })).toString('base64url')
  let cached: { issuedAt: number; expiresAt: number; token: string } | undefined
  return () => {
    const issuedAt = Math.floor(now() / 1000)
    if (cached && issuedAt >= cached.issuedAt && issuedAt < cached.expiresAt - 60) {
      return cached.token
    }
    const expiresAt = issuedAt + JWT_LIFETIME_SECONDS
    const payload = Buffer.from(JSON.stringify({
      aud: SERVICE_ACCOUNT_AUDIENCE,
      iss: credentials.issuer,
      iat: issuedAt,
      exp: expiresAt
    })).toString('base64url')
    const message = `${header}.${payload}`
    const signature = sign('sha256', Buffer.from(message), {
      key: credentials.privateKey,
      padding: constants.RSA_PKCS1_PSS_PADDING,
      saltLength: constants.RSA_PSS_SALTLEN_DIGEST
    }).toString('base64url')
    const token = `${message}.${signature}`
    cached = { issuedAt, expiresAt, token }
    return token
  }
}
