import { DEVICE_STORE_STORAGE_PREFIX } from './adapters/harmony-device-store-storage-prefix'
import {
  PAGE_STORAGE_MAX_VALUE_CHARS,
  TERMINAL_SETTINGS_STORAGE_KEYS
} from '../src/mobile-web-shell/page-storage/page-storage-keys'

const RESET_PREFIX = 'orca:harmony:settings-reset:'
const SEED_PREFIX = 'orca:harmony:settings-seed:'
const PAGE_PREFIX = 'orca:harmony:page:'

export function workspacePageStorageKey(hostId: string, key: string): string {
  return `${PAGE_PREFIX}${encodeURIComponent(hostId)}:${key}`
}

export function isWorkspaceSettingKey(key: string): boolean {
  return TERMINAL_SETTINGS_STORAGE_KEYS.some((setting) => setting === key)
}

function storageKeys(): string[] {
  const keys: string[] = []
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index)
    if (key !== null && !key.startsWith(DEVICE_STORE_STORAGE_PREFIX)) {
      keys.push(key)
    }
  }
  return keys
}

export function readShellSettingOverride(key: string): string | null | undefined {
  const value = localStorage.getItem(key)
  if (value !== null) {
    return value
  }
  return localStorage.getItem(RESET_PREFIX + key) === null ? undefined : null
}

export function initializeHarmonySettings(hostIds: readonly string[]): void {
  for (const key of TERMINAL_SETTINGS_STORAGE_KEYS) {
    const seedKey = SEED_PREFIX + key
    if (readShellSettingOverride(key) !== undefined || localStorage.getItem(seedKey) !== null) {
      continue
    }
    for (const hostId of hostIds) {
      const value = localStorage.getItem(workspacePageStorageKey(hostId, key))
      if (value !== null && value.length <= PAGE_STORAGE_MAX_VALUE_CHARS) {
        localStorage.setItem(seedKey, value)
        break
      }
    }
  }
}

export function readShellSettingSeed(key: string): string | null {
  return localStorage.getItem(SEED_PREFIX + key)
}

function getItem(key: string): string | null {
  if (!isWorkspaceSettingKey(key)) {
    return localStorage.getItem(key)
  }
  const override = readShellSettingOverride(key)
  return override === undefined ? readShellSettingSeed(key) : override
}

function removeItem(key: string): void {
  if (isWorkspaceSettingKey(key)) {
    // A reset must not restore the pre-Settings value from a host's storage.
    localStorage.setItem(RESET_PREFIX + key, '1')
  }
  localStorage.removeItem(key)
}

const shellStorage = {
  async getItem(key: string): Promise<string | null> {
    return getItem(key)
  },
  async setItem(key: string, value: string): Promise<void> {
    localStorage.setItem(key, value)
  },
  async removeItem(key: string): Promise<void> {
    removeItem(key)
  },
  async multiGet(keys: readonly string[]): Promise<[string, string | null][]> {
    return keys.map((key) => [key, getItem(key)])
  },
  async multiSet(pairs: readonly [string, string][]): Promise<void> {
    for (const [key, value] of pairs) {
      localStorage.setItem(key, value)
    }
  },
  async multiRemove(keys: readonly string[]): Promise<void> {
    for (const key of keys) {
      removeItem(key)
    }
  },
  async getAllKeys(): Promise<string[]> {
    const keys = new Set<string>()
    for (const key of storageKeys()) {
      if (key.startsWith(SEED_PREFIX)) {
        const setting = key.slice(SEED_PREFIX.length)
        if (isWorkspaceSettingKey(setting) && getItem(setting) !== null) {
          keys.add(setting)
        }
      } else if (!key.startsWith(RESET_PREFIX)) {
        keys.add(key)
      }
    }
    return [...keys]
  },
  async clear(): Promise<void> {
    for (const key of storageKeys()) {
      localStorage.removeItem(key)
    }
  }
}

export default shellStorage
