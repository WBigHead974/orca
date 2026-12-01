import type { HostGoodPath } from '../../src/transport/connection/host-path-memory'

// Expo's web IP lookup returns a public address, not the local network used for direct-route affinity.
export async function readLocalNetworkFingerprint(): Promise<string | null> {
  return null
}

export async function lastGoodPathWasDirectHere(_hostId: string): Promise<boolean> {
  return false
}

export async function recordHostGoodPath(_hostId: string, _path: HostGoodPath): Promise<void> {}
