import { expect, it, vi } from 'vitest'
import { createInMemoryAsyncStorage } from '../test-support/in-memory-async-storage'

vi.mock('@react-native-async-storage/async-storage', async () => ({
  default: (await import('../test-support/in-memory-async-storage')).createInMemoryAsyncStorage()
}))

import { loadStoredHostProfiles, writeStoredHostProfiles } from './host-metadata-store'
import { migrateLegacyPairing } from '../../harmony-web/adapters/harmony-legacy-migration'

it('keeps the legacy pairing through a failed migration and retries without overwriting another host’s token', async () => {
  const hostId = 'ba8c2170-d748-40bd-960c-f1cdbd1a64fd'
  const publicKey = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='
  let legacy: string | null = JSON.stringify([
    hostId,
    'ws://192.168.1.5:6768',
    'old-token',
    publicKey
  ])
  let writeAllowed = false
  const secrets = createInMemoryAsyncStorage()
  await secrets.setItem('other-host', 'other-token')
  await writeStoredHostProfiles([
    {
      id: 'other-host',
      name: 'Other',
      endpoint: 'ws://192.168.1.6:6768/',
      publicKeyB64: 'other-key',
      lastConnected: 1
    }
  ])
  const credentials = {
    readLegacy: async () => legacy,
    removeLegacy: async () => {
      legacy = null
    },
    readToken: secrets.getItem,
    writeToken: async (id: string, token: string) => {
      if (!writeAllowed) {
        throw new Error('Asset Store unavailable')
      }
      await secrets.setItem(id, token)
    }
  }

  await expect(migrateLegacyPairing(credentials)).rejects.toThrow('Asset Store unavailable')
  expect(legacy).toContain('old-token')
  expect((await loadStoredHostProfiles())?.map(({ id }) => id)).toEqual(['other-host'])

  writeAllowed = true
  await migrateLegacyPairing(credentials)
  expect(await loadStoredHostProfiles()).toEqual([
    {
      id: 'other-host',
      name: 'Other',
      personalName: 'Other',
      endpoint: 'ws://192.168.1.6:6768/',
      publicKeyB64: 'other-key',
      lastConnected: 1
    },
    {
      id: hostId,
      name: 'Host 1',
      endpoint: 'ws://192.168.1.5:6768/',
      publicKeyB64: publicKey,
      lastConnected: 0
    }
  ])
  expect(await secrets.getItem(hostId)).toBe('old-token')
  expect(await secrets.getItem('other-host')).toBe('other-token')
  expect(legacy).toBeNull()
})
