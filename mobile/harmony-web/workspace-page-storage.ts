import {
  isPageStorageKeyForRoute,
  pageStorageEntriesForInit,
  pageStorageKeysForRoute,
  PAGE_STORAGE_MAX_VALUE_CHARS,
  TERMINAL_SETTINGS_STORAGE_KEYS
} from '../src/mobile-web-shell/page-storage/page-storage-keys'
import { subscribeMirroredKey, writeMirroredStorage } from '../src/storage/mirrored-storage-keys'
import {
  isWorkspaceSettingKey,
  readShellSettingOverride,
  readShellSettingSeed,
  workspacePageStorageKey
} from './shell-storage'

export function readWorkspacePagePreference(hostId: string, key: string): string | null {
  try {
    if (isWorkspaceSettingKey(key)) {
      const override = readShellSettingOverride(key)
      if (override !== undefined) {
        return override
      }
      return localStorage.getItem(workspacePageStorageKey(hostId, key)) ?? readShellSettingSeed(key)
    }
    return localStorage.getItem(workspacePageStorageKey(hostId, key))
  } catch {
    return null
  }
}

export function writeWorkspacePagePreference(
  hostId: string,
  key: string,
  value: string | null
): void {
  if (isWorkspaceSettingKey(key)) {
    writeMirroredStorage(key, value)
  } else if (value === null) {
    localStorage.removeItem(workspacePageStorageKey(hostId, key))
  } else {
    localStorage.setItem(workspacePageStorageKey(hostId, key), value)
  }
}

export function workspacePageStorage(hostId: string, pathname: string) {
  const held: Record<string, string> = {}
  for (const key of pageStorageKeysForRoute(hostId, pathname)) {
    const value = readWorkspacePagePreference(hostId, key)
    if (value !== null) {
      held[key] = value
    }
  }
  const { entries, oversize } = pageStorageEntriesForInit(held)
  return { storage: entries, storageOversize: oversize }
}

export function readWorkspaceAreaPreference(hostId: string, pathname: string, key: string) {
  if (!isPageStorageKeyForRoute(key, hostId, pathname, true)) {
    throw new Error('Preference is outside this host')
  }
  const value = readWorkspacePagePreference(hostId, key)
  return {
    value: value !== null && value.length <= PAGE_STORAGE_MAX_VALUE_CHARS ? value : null
  }
}

export function subscribeWorkspacePageSettings(publish: () => void): () => void {
  const stopWatching = TERMINAL_SETTINGS_STORAGE_KEYS.map((key) =>
    subscribeMirroredKey(key, (_value, source) => {
      if (source === 'persisted') {
        publish()
      }
    })
  )
  return () => stopWatching.forEach((stop) => stop())
}
