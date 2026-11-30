import { expect, it } from 'vitest'
import { openHarmonyDeviceStoreBackend } from '../../harmony-web/adapters/harmony-device-store-backend'
import { createLocalStorageDeviceStoreBackend } from '../../harmony-web/adapters/harmony-device-store-local-storage'
import { createHarmonyDeviceStore } from '../../harmony-web/adapters/harmony-device-store'

function memoryStorage(): Storage {
  const entries = new Map<string, string>()
  return {
    get length() {
      return entries.size
    },
    key: (index) => Array.from(entries.keys())[index] ?? null,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
    clear: () => entries.clear()
  }
}

it('preserves a fallback draft across launches and a temporary key outage', async () => {
  const storage = memoryStorage()
  let saved: CryptoKey | null = null
  let available = true
  const keychain = {
    async read() {
      return available ? saved : null
    },
    async mintKey() {
      saved = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt'
      ])
      return saved
    }
  }
  const restart = (openIndexedDb: () => Promise<null>) =>
    createHarmonyDeviceStore({
      openBackend: () => openHarmonyDeviceStoreBackend(storage, openIndexedDb, keychain),
      loadPairedHostIds: async () => ['host']
    })
  expect(
    await restart(async () => null).write('host', 'draft', [{ key: 'editor', value: 'draft text' }])
  ).toEqual({ written: true })

  available = false
  const store = restart(async () => {
    throw new Error('a pinned fallback must open without IndexedDB')
  })
  expect(await store.read('host', 'draft', ['editor'])).toEqual({ status: 'unavailable' })
  available = true
  expect(await store.open()).toBe('ready')
  expect(await store.read('host', 'draft', ['editor'])).toEqual({
    status: 'ok',
    values: ['draft text']
  })
})

it('refuses a batch that would cross the draft cap without replacing an existing draft', async () => {
  const backend = createLocalStorageDeviceStoreBackend(memoryStorage())
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt'
  ])
  const store = createHarmonyDeviceStore({
    openBackend: async () => ({ backend, key }),
    loadPairedHostIds: async () => ['host']
  })
  expect(await store.write('host', 'draft', [{ key: 'editor', value: 'keep this draft' }])).toEqual(
    {
      written: true
    }
  )

  const oneBlock = 'a'.repeat(4068)
  const fillsCap = Array.from({ length: 4096 }, (_, index) => ({
    key: `block-${index}`,
    value: oneBlock
  }))
  expect(await store.write('host', 'draft', [{ key: 'editor', value: null }, ...fillsCap])).toEqual(
    {
      written: true
    }
  )
  expect(
    await store.write('host', 'draft', [
      { key: 'block-0', value: 'replace' },
      { key: 'overflow', value: 'too much' }
    ])
  ).toEqual({ written: false, refusal: 'over-cap' })
  expect(await store.read('host', 'draft', ['block-0', 'overflow'])).toEqual({
    status: 'ok',
    values: [oneBlock, null]
  })
})
