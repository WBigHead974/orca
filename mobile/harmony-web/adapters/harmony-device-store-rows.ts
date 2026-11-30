import { sha256 } from '@noble/hashes/sha256'
import { bytesToHex } from '@noble/hashes/utils'
import type { DeviceStoreTable } from '../../src/device-store/device-store-seal'
import { joinUri } from '../../src/mobile-web-shell/generations/generation-cache-uri'
import { deriveHostCacheKey } from '../../src/mobile-web-shell/generations/host-cache-key'
import type { HarmonySealedRecord } from './harmony-device-store-seal'

// Storage keys hold only hashes: no host id, worktree path or page key ever lands in one.
export const HARMONY_STORE_ROOTS: Readonly<Record<DeviceStoreTable, string>> = {
  cache: 'harmony://orca-store/v1',
  draft: 'harmony://orca-drafts/v1'
}

export type HarmonyDeviceStoreRecord = HarmonySealedRecord & {
  readonly uri: string
  readonly table: DeviceStoreTable
  readonly hostHash: string
}

export type HarmonyStoreWrite =
  | {
      readonly uri: string
      readonly table: DeviceStoreTable
      readonly hostHash: string
      readonly record: HarmonySealedRecord
    }
  | {
      readonly uri: string
      readonly table: DeviceStoreTable
      readonly hostHash: string
      readonly record: null
    }

// A backend applies a batch in order or throws: the store reports that as unavailable.
export type HarmonyDeviceStoreBackend = {
  readRows(uris: readonly string[]): Promise<(HarmonySealedRecord | null)[]>
  writeRows(ops: readonly HarmonyStoreWrite[]): Promise<void>
  deleteRow(uri: string): Promise<void>
  deleteHost(table: DeviceStoreTable, hostHash: string): Promise<void>
  hasRows(): Promise<boolean>
  listRows(): Promise<HarmonyDeviceStoreRecord[]>
}

export function harmonyHostHash(hostId: string): string {
  return deriveHostCacheKey(hostId)
}

export function harmonyHostUri(table: DeviceStoreTable, hostHash: string): string {
  return joinUri(HARMONY_STORE_ROOTS[table], hostHash)
}

export function harmonyRowUri(table: DeviceStoreTable, hostHash: string, key: string): string {
  return joinUri(harmonyHostUri(table, hostHash), bytesToHex(sha256(key)))
}

export function harmonyHostHashOfRow(uri: string): string | null {
  for (const table of ['cache', 'draft'] as const) {
    const root = `${HARMONY_STORE_ROOTS[table]}/`
    if (uri.startsWith(root)) {
      const [hostHash, keyName] = uri.slice(root.length).split('/')
      return hostHash && keyName ? hostHash : null
    }
  }
  return null
}

export function harmonyTableOfRow(uri: string): DeviceStoreTable | null {
  return uri.startsWith(`${HARMONY_STORE_ROOTS.cache}/`)
    ? 'cache'
    : uri.startsWith(`${HARMONY_STORE_ROOTS.draft}/`)
      ? 'draft'
      : null
}
