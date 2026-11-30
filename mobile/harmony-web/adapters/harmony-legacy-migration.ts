import { enqueueHostListMutation } from '../../src/host-catalog/host-list-mutation-queue'
import { dropSharedHostListLoad } from '../../src/host-catalog/host-list-load-sharing'
import {
  readStoredHostProfilesForMutation,
  writeStoredHostProfiles
} from '../../src/host-catalog/host-metadata-store'
import { getNextHostNameFromHosts } from '../../src/host-catalog/host-names'
import { parseLegacyHarmonyCredential } from '../pairing-credential'

type LegacyCredentialStore = {
  readLegacy(): Promise<string | null>
  removeLegacy(): Promise<void>
  readToken(hostId: string): Promise<string | null>
  writeToken(hostId: string, token: string): Promise<void>
}

export function migrateLegacyPairing(credentials: LegacyCredentialStore): Promise<string | null> {
  return enqueueHostListMutation(async () => {
    const raw = await credentials.readLegacy()
    if (raw === null) {
      return null
    }
    const legacy = parseLegacyHarmonyCredential(raw)
    if (!legacy) {
      throw new Error('Invalid saved HarmonyOS pairing')
    }
    const hosts = await readStoredHostProfilesForMutation()
    if (
      hosts.some(({ id, publicKeyB64 }) => id === legacy.id && publicKeyB64 !== legacy.publicKeyB64)
    ) {
      throw new Error('Saved HarmonyOS pairing conflicts with the host catalog')
    }
    const existing = hosts.find(({ publicKeyB64 }) => publicKeyB64 === legacy.publicKeyB64)
    const id = existing?.id ?? legacy.id
    if (!existing || !(await credentials.readToken(id))) {
      await credentials.writeToken(id, legacy.deviceToken)
      if ((await credentials.readToken(id)) !== legacy.deviceToken) {
        throw new Error('Saved HarmonyOS token could not be verified')
      }
    }
    if (!existing) {
      await writeStoredHostProfiles([
        ...hosts,
        {
          id,
          name: getNextHostNameFromHosts(hosts),
          endpoint: legacy.endpoint,
          publicKeyB64: legacy.publicKeyB64,
          lastConnected: 0
        }
      ])
    }
    dropSharedHostListLoad()
    await credentials.removeLegacy()
    return id
  })
}
