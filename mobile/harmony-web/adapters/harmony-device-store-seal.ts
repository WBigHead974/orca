import type { DeviceStoreTable } from '../../src/device-store/device-store-seal'

// Same binding as the native store's seal: a record copied to another host, table or key fails its tag.
export type HarmonyDeviceStoreBinding = {
  readonly hostId: string
  readonly table: DeviceStoreTable
  readonly key: string
}

export type HarmonySealedRecord = {
  readonly bytes: Uint8Array<ArrayBuffer>
  readonly usedAt: number
}

const encoder = new TextEncoder()
const IV_BYTES = 12

function additionalData({
  hostId,
  table,
  key
}: HarmonyDeviceStoreBinding): Uint8Array<ArrayBuffer> {
  return encoder.encode(`${hostId}\0${table}\0${key}`)
}

export async function sealHarmonyDeviceStoreValue(
  cryptoKey: CryptoKey,
  binding: HarmonyDeviceStoreBinding,
  value: string
): Promise<Uint8Array<ArrayBuffer>> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: additionalData(binding) },
    cryptoKey,
    encoder.encode(value)
  )
  const sealed = new Uint8Array(IV_BYTES + ciphertext.byteLength)
  sealed.set(iv)
  sealed.set(new Uint8Array(ciphertext), IV_BYTES)
  return sealed
}

// Null for a torn, tampered or moved record: its tag fails against this value's binding.
export async function openHarmonyDeviceStoreValue(
  cryptoKey: CryptoKey,
  binding: HarmonyDeviceStoreBinding,
  sealed: Uint8Array<ArrayBuffer>
): Promise<string | null> {
  if (sealed.byteLength <= IV_BYTES) {
    return null
  }
  try {
    const plaintext = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: sealed.subarray(0, IV_BYTES),
        additionalData: additionalData(binding)
      },
      cryptoKey,
      sealed.subarray(IV_BYTES)
    )
    return new TextDecoder().decode(plaintext)
  } catch {
    return null
  }
}
