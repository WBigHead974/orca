import { DEVICE_STORE_STORAGE_PREFIX } from './adapters/harmony-device-store-storage-prefix'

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

const shellStorage = {
  async getItem(key: string): Promise<string | null> {
    return localStorage.getItem(key)
  },
  async setItem(key: string, value: string): Promise<void> {
    localStorage.setItem(key, value)
  },
  async removeItem(key: string): Promise<void> {
    localStorage.removeItem(key)
  },
  async multiGet(keys: readonly string[]): Promise<[string, string | null][]> {
    return keys.map((key) => [key, localStorage.getItem(key)])
  },
  async multiSet(pairs: readonly [string, string][]): Promise<void> {
    for (const [key, value] of pairs) {
      localStorage.setItem(key, value)
    }
  },
  async multiRemove(keys: readonly string[]): Promise<void> {
    for (const key of keys) {
      localStorage.removeItem(key)
    }
  },
  async getAllKeys(): Promise<string[]> {
    return storageKeys()
  },
  async clear(): Promise<void> {
    for (const key of storageKeys()) {
      localStorage.removeItem(key)
    }
  }
}

export default shellStorage
