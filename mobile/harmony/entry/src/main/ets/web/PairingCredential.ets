import { util } from '@kit.ArkTS'
import { asset } from '@kit.AssetStoreKit'
import { BusinessError } from '@kit.BasicServicesKit'

export const PAIRING_CREDENTIAL_MAX_BYTES = 1024
const legacyAlias = new util.TextEncoder().encodeInto('orca-harmony-direct-pairing')
const deviceStoreAlias = new util.TextEncoder().encodeInto('orca-harmony-device-store-key-v1')
const relayJournalKey = 'orca.mobile-relay.pairing-journal.v1'
const relayHostKey = /^orca\.mobile-relay\.(?:credentials|direct-upgrade)\.[A-Za-z0-9_-]{1,64}$/

export function readDeviceStoreKey(): Promise<string | undefined> {
  return readCredential(deviceStoreAlias)
}

export async function writeDeviceStoreKey(value: string): Promise<string> {
  if (typeof value !== 'string' || value.length !== 64 || /[^a-f0-9]/.test(value)) {
    throw new Error('Invalid device store key')
  }
  const existing = await readDeviceStoreKey()
  if (existing !== undefined) {
    return existing
  }
  try {
    await writeCredential(deviceStoreAlias, value, asset.ConflictResolution.THROW_ERROR)
    return value
  } catch {
    const saved = await readDeviceStoreKey()
    if (saved !== undefined) {
      return saved
    }
    throw new Error('Device store key could not be saved')
  }
}

function hostTokenAlias(hostId: string): Uint8Array {
  if (typeof hostId !== 'string' || hostId.length === 0 || hostId.length > 64 || /[^A-Za-z0-9_-]/.test(hostId)) {
    throw new Error('Invalid host ID')
  }
  return new util.TextEncoder().encodeInto(`orca-harmony-token:${hostId}`)
}

export function readLegacyPairingCredential(): Promise<string | undefined> {
  return readCredential(legacyAlias)
}

export function deleteLegacyPairingCredential(): Promise<void> {
  return deleteCredential(legacyAlias)
}

export function readHostToken(hostId: string): Promise<string | undefined> {
  return readCredential(hostTokenAlias(hostId))
}

export function writeHostToken(hostId: string, token: string): Promise<void> {
  return writeCredential(hostTokenAlias(hostId), token)
}

export function deleteHostToken(hostId: string): Promise<void> {
  return deleteCredential(hostTokenAlias(hostId))
}

export async function readRelaySecret(key: string): Promise<string | undefined> {
  return readCredential(relaySecretAlias(key))
}

export async function writeRelaySecret(key: string, value: string): Promise<void> {
  return writeCredential(relaySecretAlias(key), value)
}

export async function deleteRelaySecret(key: string): Promise<void> {
  return deleteCredential(relaySecretAlias(key))
}

function relaySecretAlias(key: string): Uint8Array {
  if (typeof key !== 'string' || (key !== relayJournalKey && !relayHostKey.test(key))) {
    throw new Error('Invalid relay secret key')
  }
  return new util.TextEncoder().encodeInto(key)
}

async function readCredential(alias: Uint8Array): Promise<string | undefined> {
  const query: asset.AssetMap = new Map()
  query.set(asset.Tag.ALIAS, alias)
  query.set(asset.Tag.RETURN_TYPE, asset.ReturnType.ALL)
  try {
    const records = await asset.query(query)
    const secret = records[0]?.get(asset.Tag.SECRET)
    if (!(secret instanceof Uint8Array)) {
      throw new Error('Pairing credential is unreadable')
    }
    return new util.TextDecoder('utf-8', { fatal: true }).decodeToString(secret)
  } catch (error) {
    if ((error as BusinessError).code === asset.ErrorCode.NOT_FOUND) {
      return undefined
    }
    throw new Error('Pairing credential could not be read')
  }
}

async function writeCredential(
  alias: Uint8Array,
  value: string,
  conflictResolution: asset.ConflictResolution = asset.ConflictResolution.OVERWRITE
): Promise<void> {
  if (typeof value !== 'string' || value.length === 0 || value.length > PAIRING_CREDENTIAL_MAX_BYTES) {
    throw new Error('Invalid pairing credential length')
  }
  const bytes = new util.TextEncoder().encodeInto(value)
  if (bytes.byteLength > PAIRING_CREDENTIAL_MAX_BYTES) {
    throw new Error('Invalid pairing credential length')
  }
  const record: asset.AssetMap = new Map()
  record.set(asset.Tag.ALIAS, alias)
  record.set(asset.Tag.SECRET, bytes)
  record.set(asset.Tag.ACCESSIBILITY, asset.Accessibility.DEVICE_UNLOCKED)
  record.set(asset.Tag.SYNC_TYPE, asset.SyncType.NEVER)
  record.set(asset.Tag.CONFLICT_RESOLUTION, conflictResolution)
  await asset.add(record)
}

async function deleteCredential(alias: Uint8Array): Promise<void> {
  const query: asset.AssetMap = new Map()
  query.set(asset.Tag.ALIAS, alias)
  try {
    await asset.remove(query)
  } catch (error) {
    if ((error as BusinessError).code !== asset.ErrorCode.NOT_FOUND) {
      throw new Error('Pairing credential could not be removed')
    }
  }
}
