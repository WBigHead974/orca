import type { DeviceStoreTable } from '../../src/device-store/device-store-seal'
import {
  decodeBase64Bytes,
  encodeBase64Bytes
} from '../../src/transport/encryption/base64-byte-codec'
import {
  harmonyHostHashOfRow,
  harmonyHostUri,
  harmonyTableOfRow,
  type HarmonyDeviceStoreBackend,
  type HarmonyDeviceStoreRecord
} from './harmony-device-store-rows'
import type { HarmonySealedRecord } from './harmony-device-store-seal'
import { DEVICE_STORE_STORAGE_PREFIX } from './harmony-device-store-storage-prefix'

type Envelope = { readonly sealed: string; readonly usedAt: number }

function storageKey(uri: string): string {
  return `${DEVICE_STORE_STORAGE_PREFIX}${uri}`
}

function decodeEnvelope(raw: string | null): HarmonySealedRecord | null {
  if (raw === null) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('sealed' in parsed) ||
      typeof parsed.sealed !== 'string' ||
      !('usedAt' in parsed) ||
      typeof parsed.usedAt !== 'number' ||
      !Number.isFinite(parsed.usedAt)
    ) {
      return null
    }
    return { bytes: new Uint8Array(decodeBase64Bytes(parsed.sealed)), usedAt: parsed.usedAt }
  } catch {
    return null
  }
}

export function createLocalStorageDeviceStoreBackend(storage: Storage): HarmonyDeviceStoreBackend {
  function rowKeys(): string[] {
    const keys: string[] = []
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      if (key?.startsWith(DEVICE_STORE_STORAGE_PREFIX)) {
        const uri = key.slice(DEVICE_STORE_STORAGE_PREFIX.length)
        if (harmonyHostHashOfRow(uri) !== null) {
          keys.push(uri)
        }
      }
    }
    return keys
  }

  function write(key: string, value: string | null): void {
    if (value === null) {
      storage.removeItem(key)
    } else {
      storage.setItem(key, value)
    }
  }

  return {
    async readRows(uris) {
      return uris.map((uri) => decodeEnvelope(storage.getItem(storageKey(uri))))
    },
    async writeRows(ops) {
      const changes = ops.map(({ uri, record }) => ({
        key: storageKey(uri),
        value:
          record === null
            ? null
            : JSON.stringify({
                sealed: encodeBase64Bytes(record.bytes),
                usedAt: record.usedAt
              } satisfies Envelope)
      }))
      const applied: { key: string; old: string | null }[] = []
      try {
        for (const { key, value } of changes) {
          const old = storage.getItem(key)
          write(key, value)
          applied.push({ key, old })
        }
      } catch (error) {
        // Web Storage has no transaction. Reverse successful operations to recover from quota errors.
        for (let index = applied.length - 1; index >= 0; index -= 1) {
          const { key, old } = applied[index]!
          write(key, old)
        }
        throw error
      }
    },
    deleteRow: async (uri) => {
      storage.removeItem(storageKey(uri))
    },
    deleteHost: async (table: DeviceStoreTable, hostHash: string) => {
      const prefix = `${harmonyHostUri(table, hostHash)}/`
      for (const uri of rowKeys()) {
        if (uri.startsWith(prefix)) {
          storage.removeItem(storageKey(uri))
        }
      }
    },
    hasRows: async () => rowKeys().length > 0,
    listRows: async () => {
      const found: HarmonyDeviceStoreRecord[] = []
      for (const uri of rowKeys()) {
        const table = harmonyTableOfRow(uri)
        const hostHash = harmonyHostHashOfRow(uri)
        const record = decodeEnvelope(storage.getItem(storageKey(uri)))
        if (table !== null && hostHash !== null && record !== null) {
          found.push({ uri, table, hostHash, ...record })
        }
      }
      return found
    }
  }
}
