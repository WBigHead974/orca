import { util } from '@kit.ArkTS'
import { asset } from '@kit.AssetStoreKit'
import { BusinessError } from '@kit.BasicServicesKit'

export const PAIRING_CREDENTIAL_MAX_BYTES = 1024
const alias = new util.TextEncoder().encodeInto('orca-harmony-direct-pairing')

export async function readPairingCredential(): Promise<string | undefined> {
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

export async function writePairingCredential(value: string): Promise<void> {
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
  record.set(asset.Tag.CONFLICT_RESOLUTION, asset.ConflictResolution.OVERWRITE)
  await asset.add(record)
}

export async function deletePairingCredential(): Promise<void> {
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
