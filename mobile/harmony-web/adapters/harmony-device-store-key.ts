import { bytesToHex, hexToBytes } from '@noble/hashes/utils'
import { withTimeoutResult } from '../../../src/shared/concurrency/promise-timeout-fallback'

export type HarmonyDeviceStoreKeychain = {
  read(): Promise<CryptoKey | null>
  mintKey(): Promise<CryptoKey>
}

const KEYCHAIN_TIMEOUT_MS = 5000

function importKey(hex: string): Promise<CryptoKey> {
  if (!/^[0-9a-f]{64}$/.test(hex)) {
    throw new Error('Invalid Harmony device store key')
  }
  return crypto.subtle.importKey('raw', new Uint8Array(hexToBytes(hex)), 'AES-GCM', false, [
    'encrypt',
    'decrypt'
  ])
}

export function createAssetStoreDeviceStoreKeychain(): HarmonyDeviceStoreKeychain {
  return {
    async read() {
      const { requestHarmonyNative } = await import('../native-request')
      const hex = await requestHarmonyNative('loadDeviceStoreKey')
      return hex === null ? null : importKey(hex)
    },
    async mintKey() {
      const { requestHarmonyNative } = await import('../native-request')
      const raw = crypto.getRandomValues(new Uint8Array(32))
      const saved = await requestHarmonyNative('saveDeviceStoreKey', bytesToHex(raw))
      if (saved === null) {
        throw new Error('Harmony device store key could not be saved')
      }
      return importKey(saved)
    }
  }
}

export async function loadHarmonyDeviceStoreKey(
  keychain: HarmonyDeviceStoreKeychain,
  hasStoredValues: () => Promise<boolean>
): Promise<CryptoKey | null> {
  const read = await withTimeoutResult(keychain.read(), KEYCHAIN_TIMEOUT_MS)
  if (!read.ok || read.value !== null) {
    return read.ok ? read.value : null
  }
  if (await hasStoredValues()) {
    // Preserve existing drafts if the stored key becomes unavailable.
    return null
  }
  const minted = await withTimeoutResult(keychain.mintKey(), KEYCHAIN_TIMEOUT_MS)
  return minted.ok ? minted.value : null
}
