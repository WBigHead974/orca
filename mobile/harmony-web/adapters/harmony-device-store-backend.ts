import {
  createAssetStoreDeviceStoreKeychain,
  loadHarmonyDeviceStoreKey,
  type HarmonyDeviceStoreKeychain
} from './harmony-device-store-key'
import { openIndexedDbDeviceStore } from './harmony-device-store-indexeddb'
import { createLocalStorageDeviceStoreBackend } from './harmony-device-store-local-storage'
import type { HarmonyDeviceStoreBackend } from './harmony-device-store-rows'
import { DEVICE_STORE_STORAGE_PREFIX } from './harmony-device-store-storage-prefix'

const BACKEND_KEY = `${DEVICE_STORE_STORAGE_PREFIX}backend`

export type HarmonyDeviceStoreCandidate = {
  readonly backend: HarmonyDeviceStoreBackend
  readonly keychain: HarmonyDeviceStoreKeychain
}

type OpenedStore = { readonly backend: HarmonyDeviceStoreBackend; readonly key: CryptoKey }

export async function openHarmonyDeviceStoreBackend(
  storage: Storage,
  openIndexedDb: () => Promise<HarmonyDeviceStoreCandidate | null> = openIndexedDbDeviceStore,
  fallbackKeychain: HarmonyDeviceStoreKeychain = createAssetStoreDeviceStoreKeychain()
): Promise<OpenedStore | null> {
  const pinned = storage.getItem(BACKEND_KEY)
  if (pinned !== null && pinned !== 'indexeddb' && pinned !== 'localstorage') {
    return null
  }

  const fallback = createLocalStorageDeviceStoreBackend(storage)
  const useFallback = pinned === 'localstorage' || (pinned === null && (await fallback.hasRows()))
  const primary = useFallback ? null : await openIndexedDb()
  if (pinned === 'indexeddb' && primary === null) {
    return null
  }
  const kind = primary === null ? 'localstorage' : 'indexeddb'
  const { backend, keychain } = primary ?? {
    backend: fallback,
    keychain: fallbackKeychain
  }
  const key = await loadHarmonyDeviceStoreKey(keychain, backend.hasRows)
  if (key === null && pinned === null && primary && !(await primary.backend.hasRows())) {
    // Some WebViews support rows but cannot persist a CryptoKey.
    const fallbackKey = await loadHarmonyDeviceStoreKey(fallbackKeychain, fallback.hasRows)
    if (fallbackKey !== null) {
      storage.setItem(BACKEND_KEY, 'localstorage')
      return { backend: fallback, key: fallbackKey }
    }
  }
  if (key === null) {
    return null
  }
  if (pinned === null) {
    // Pin before exposing the backend, so a later outage cannot initialize a different store.
    storage.setItem(BACKEND_KEY, kind)
  }
  return { backend, key }
}
