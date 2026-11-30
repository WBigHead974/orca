import { classifyRemotePairingHostname } from '../../src/shared/remote-runtime/pairing/remote-pairing-address'
import { decodeCanonicalBase64Bytes } from '../src/transport/encryption/base64-byte-codec'

export type HarmonyPairingCredential = {
  id: string
  endpoint: string
  deviceToken: string
  publicKeyB64: string
}

export function validateHarmonyCredential(
  credential: HarmonyPairingCredential
): HarmonyPairingCredential | null {
  try {
    const endpoint = new URL(credential.endpoint)
    const hostname = endpoint.hostname.replace(/^\[|\]$/g, '')
    if (
      !['ws:', 'wss:'].includes(endpoint.protocol) ||
      !hostname ||
      ['0.0.0.0', '::'].includes(hostname) ||
      classifyRemotePairingHostname(hostname) === 'loopback' ||
      endpoint.port === '0' ||
      endpoint.username ||
      endpoint.password ||
      endpoint.hash ||
      decodeCanonicalBase64Bytes(credential.publicKeyB64)?.length !== 32
    ) {
      return null
    }
    return { ...credential, endpoint: endpoint.href }
  } catch {
    return null
  }
}

export function parseLegacyHarmonyCredential(raw: string): HarmonyPairingCredential | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed) || parsed.length !== 4) {
      return null
    }
    const [id, endpoint, deviceToken, publicKeyB64] = parsed
    if (
      typeof id !== 'string' ||
      id.length !== 36 ||
      /[^a-f0-9-]/.test(id) ||
      typeof endpoint !== 'string' ||
      typeof deviceToken !== 'string' ||
      typeof publicKeyB64 !== 'string' ||
      !deviceToken
    ) {
      return null
    }
    return validateHarmonyCredential({ id, endpoint, publicKeyB64, deviceToken })
  } catch {
    return null
  }
}
