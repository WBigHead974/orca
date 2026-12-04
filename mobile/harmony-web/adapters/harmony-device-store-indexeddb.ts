import { withTimeoutResult } from '../../../src/shared/concurrency/promise-timeout-fallback'
import type { HarmonyDeviceStoreCandidate } from './harmony-device-store-backend'
import type { HarmonyDeviceStoreKeychain } from './harmony-device-store-key'
import {
  harmonyHostUri,
  type HarmonyDeviceStoreBackend,
  type HarmonyDeviceStoreRecord
} from './harmony-device-store-rows'
import type { HarmonySealedRecord } from './harmony-device-store-seal'

const DATABASE_NAME = 'orca-device-store'
const DATABASE_VERSION = 1
const ROW_STORE = 'rows'
const KEY_STORE = 'keys'
const KEY_ID = 'device-store-key'
const OPEN_TIMEOUT_MS = 5000

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('IndexedDB transaction aborted'))
  })
}

function isSealedRecord(value: unknown): value is HarmonySealedRecord {
  return (
    typeof value === 'object' &&
    value !== null &&
    'bytes' in value &&
    value.bytes instanceof Uint8Array &&
    value.bytes.buffer instanceof ArrayBuffer &&
    'usedAt' in value &&
    typeof value.usedAt === 'number' &&
    Number.isFinite(value.usedAt)
  )
}

function isStoreRecord(value: unknown): value is HarmonyDeviceStoreRecord {
  return (
    isSealedRecord(value) &&
    'uri' in value &&
    typeof value.uri === 'string' &&
    'hostHash' in value &&
    typeof value.hostHash === 'string' &&
    'table' in value &&
    (value.table === 'draft' || value.table === 'cache')
  )
}

async function readKey(store: IDBObjectStore): Promise<CryptoKey | null> {
  const key: unknown = await requestResult(store.get(KEY_ID))
  if (key === undefined) {
    return null
  }
  if (!(key instanceof CryptoKey)) {
    throw new Error('Unreadable HarmonyOS device store key')
  }
  return key
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    let blocked = false
    request.onupgradeneeded = () => {
      request.result.createObjectStore(ROW_STORE, { keyPath: 'uri' })
      request.result.createObjectStore(KEY_STORE)
    }
    request.onsuccess = () => {
      if (blocked) {
        request.result.close()
      } else {
        resolve(request.result)
      }
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      blocked = true
      reject(new Error('IndexedDB open is blocked'))
    }
  })
}

function indexedDbStore(database: () => Promise<IDBDatabase>): HarmonyDeviceStoreCandidate {
  const withStore = async <T>(
    mode: IDBTransactionMode,
    storeName: string,
    run: (store: IDBObjectStore) => T | Promise<T>
  ): Promise<T> => {
    const transaction = (await database()).transaction(storeName, mode)
    const done = transactionDone(transaction)
    const [result] = await Promise.all([
      (async () => {
        try {
          return await run(transaction.objectStore(storeName))
        } catch (error) {
          transaction.abort()
          throw error
        }
      })(),
      done
    ])
    return result
  }

  const backend: HarmonyDeviceStoreBackend = {
    readRows: (uris) =>
      withStore('readonly', ROW_STORE, async (store) => {
        const found = await Promise.all(uris.map((uri) => requestResult(store.get(uri))))
        return found.map((row) => (isSealedRecord(row) ? row : null))
      }),
    writeRows: (ops) =>
      withStore('readwrite', ROW_STORE, (store) => {
        for (const op of ops) {
          if (op.record) {
            const row: HarmonyDeviceStoreRecord = {
              uri: op.uri,
              table: op.table,
              hostHash: op.hostHash,
              ...op.record
            }
            store.put(row)
          } else {
            store.delete(op.uri)
          }
        }
      }),
    deleteHost: (table, hostHash) =>
      withStore('readwrite', ROW_STORE, (store) => {
        const hostUri = harmonyHostUri(table, hostHash)
        store.delete(IDBKeyRange.bound(`${hostUri}/`, `${hostUri}/\uFFFF`))
      }),
    deleteRow: (uri) =>
      withStore('readwrite', ROW_STORE, (store) => {
        store.delete(uri)
      }),
    hasRows: () =>
      withStore('readonly', ROW_STORE, async (store) => (await requestResult(store.count())) > 0),
    listRows: () =>
      withStore('readonly', ROW_STORE, async (store) =>
        (await requestResult(store.getAll())).filter(isStoreRecord)
      )
  }

  const keychain: HarmonyDeviceStoreKeychain = {
    read: () => withStore('readonly', KEY_STORE, readKey),
    async mintKey() {
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt'
      ])
      return withStore('readwrite', KEY_STORE, async (store) => {
        const existing = await readKey(store)
        if (existing === null) {
          store.add(key, KEY_ID)
        }
        return existing ?? key
      })
    }
  }
  return { backend, keychain }
}

let openedDatabase: Promise<IDBDatabase> | null = null

function database(): Promise<IDBDatabase> {
  openedDatabase ??= openDatabase().then(
    (opened) => {
      const close = () => {
        opened.close()
        openedDatabase = null
      }
      opened.onversionchange = close
      opened.onclose = close
      return opened
    },
    (error: unknown) => {
      openedDatabase = null
      throw error
    }
  )
  return openedDatabase
}

export async function openIndexedDbDeviceStore(): Promise<HarmonyDeviceStoreCandidate | null> {
  if (typeof indexedDB === 'undefined') {
    return null
  }
  const opened = await withTimeoutResult(database(), OPEN_TIMEOUT_MS)
  return opened.ok ? indexedDbStore(database) : null
}
