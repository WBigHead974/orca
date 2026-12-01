import {
  loadHostCatalog,
  resolvePairingHostIdentity,
  savePairedHost
} from '../src/host-catalog/host-store'
import { sortHostsByLastConnected } from '../src/host-catalog/host-catalog-selection'
import type { HostProfile } from '../src/host-catalog/host-profile'
import { readStoredHostProfilesForMutation } from '../src/host-catalog/host-metadata-store'
import { translate } from '../src/i18n/mobile-i18n'
import { runKeyedSerializedOperation } from '../../src/shared/concurrency/keyed-serialized-operations'
import type { PairingOffer } from '../../src/shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import { classifyRemotePairingHostname } from '../../src/shared/remote-runtime/pairing/remote-pairing-address'
import type { BridgeInitHost } from '../src/mobile-web-shell/bridge/protocol/bridge-envelope'
import { exchangePairingTicket } from '../src/pairing/pairing-ticket-exchange'
import { decodeHostStatusReply, readHostStatusReply } from '../src/query/host-status-query'
import { evaluateCompat } from '../src/transport/connection/protocol-compat'
import { startRuntimeStatusProbe } from '../src/transport/connection/runtime-status-probe'
import { createStableLogicalRpcClient } from '../src/transport/connection/stable-logical-rpc-client'
import type { HostStatusReply } from '../src/transport/hosts/host-status-reply-schema'
import { connect } from '../src/transport/rpc/direct-rpc-connect'
import { AUTH_REJECTED } from '../src/transport/rpc/rpc-client-authentication-retry'
import type { RpcClient } from '../src/transport/rpc/rpc-client-contract'
import { requestHarmonyNative } from './native-request'
import { createHarmonySocket } from './native-websocket'
import { validateHarmonyCredential } from './pairing-credential'
import { initializeHarmonySettings } from './shell-storage'
import {
  clearBlockedLegacyPairing,
  isHarmonyLegacyPairingBlocked,
  migrateLegacyPairing
} from './adapters/harmony-legacy-migration'
import { startDeviceStore } from './adapters/harmony-device-store'
import {
  readHostDeviceToken,
  writeHostDeviceToken
} from './adapters/harmony-host-device-token-store'
import {
  acquireHarmonyHostClient,
  refreshHarmonyHostClient,
  releaseHarmonyHostClient
} from './adapters/harmony-rpc-client-provider'

export type HarmonyHost = {
  client: RpcClient
  clientId: string
  host: BridgeInitHost
  dispose: () => void
  readStatus: () => HostStatusReply | null
  subscribeStatus: (listener: () => void) => () => void
}

export { isHarmonyLegacyPairingBlocked }

const CONNECTION_TIMEOUT_MS = 22_000
const pairingPublicKeys = new Map<string, Promise<void>>()

const connectionErrorCopy = {
  phoneUpdate: () =>
    translate('harmony.connection.phoneUpdate', 'Update Orca on this phone to connect.'),
  hostUpdate: () =>
    translate('harmony.connection.hostUpdate', 'Update Orca on the paired host to connect.'),
  pairingRefused: () =>
    translate(
      'harmony.connection.pairingRefused',
      'Pairing was refused. Create a new mobile pairing link.'
    ),
  unreachable: () =>
    translate(
      'harmony.connection.unreachable',
      'Could not reach the Orca host. Check the address and network, then retry.'
    ),
  invalidLink: () =>
    translate('harmony.connection.invalidLink', 'Enter an Orca mobile pairing link.'),
  invalidDirectAddress: () =>
    translate(
      'harmony.connection.invalidDirectAddress',
      'Use a pairing link with a reachable direct address.'
    ),
  saveFailed: () =>
    translate('harmony.connection.saveFailed', 'Could not save the pairing on this device.'),
  readFailed: () => translate('harmony.connection.readFailed', 'Could not read the saved pairing.'),
  clearLegacyFailed: () =>
    translate('harmony.startup.clearLegacyFailed', 'Could not clear the saved pairing. Try again.')
}

class HarmonyConnectionError extends Error {
  constructor(readonly reason: keyof typeof connectionErrorCopy) {
    super(reason)
  }
}

export function harmonyConnectionErrorMessage(cause: unknown): string {
  if (isHarmonyLegacyPairingBlocked(cause)) {
    return translate('harmony.startup.legacyBlocked', 'Could not import the saved pairing.')
  }
  return cause instanceof HarmonyConnectionError
    ? connectionErrorCopy[cause.reason]()
    : translate('harmony.connection.failed', 'Orca could not connect to the computer.')
}

function checkHostCompatibility(status: HostStatusReply | null): HostStatusReply {
  const compat = evaluateCompat({
    desktopProtocolVersion: status?.protocolVersion,
    desktopMinCompatibleMobileVersion: status?.minCompatibleMobileVersion
  })
  if (status && compat.kind === 'ok') {
    return status
  }
  if (compat.kind === 'blocked' && compat.reason === 'mobile-too-old') {
    throw new HarmonyConnectionError('phoneUpdate')
  }
  throw new HarmonyConnectionError('hostUpdate')
}

async function readCompatibleStatus(client: RpcClient): Promise<HostStatusReply> {
  try {
    const reply = await readHostStatusReply(client, {
      timeoutMs: CONNECTION_TIMEOUT_MS,
      budgetSpansConnect: true
    })
    if (!reply.ok) {
      throw new Error(reply.error.code === 'unauthorized' ? AUTH_REJECTED : 'Status unavailable')
    }
    return checkHostCompatibility(decodeHostStatusReply(reply)?.status ?? null)
  } catch (error) {
    if (
      client.getState() === 'auth-failed' ||
      (error instanceof Error && error.message === AUTH_REJECTED)
    ) {
      throw new HarmonyConnectionError('pairingRefused')
    }
    if (error instanceof HarmonyConnectionError) {
      throw error
    }
    throw new HarmonyConnectionError('unreachable')
  }
}

async function connectPairedHost(profile: HostProfile): Promise<HarmonyHost> {
  const acquisition = {}
  const { client, clientId } = await acquireHarmonyHostClient(profile, acquisition).catch(() => {
    throw new HarmonyConnectionError('unreachable')
  })
  const release = () => releaseHarmonyHostClient(profile, acquisition)
  try {
    const status = await readCompatibleStatus(client)
    return openedHost(profile, client, clientId, status, release)
  } catch (error) {
    release()
    throw error
  }
}

function openedHost(
  profile: HostProfile,
  client: RpcClient,
  clientId: string,
  status: HostStatusReply,
  release: () => void
): HarmonyHost {
  const machineName = status.machineName?.trim().slice(0, 128)
  const listeners = new Set<() => void>()
  let current: HostStatusReply | null = status
  let stopProbe: (() => void) | undefined
  const publish = (next: HostStatusReply | null) => {
    if (current !== next) {
      current = next
      listeners.forEach((listener) => listener())
    }
  }
  const stopListening = client.onStateChange((state) => {
    stopProbe?.()
    publish(null)
    if (state === 'connected') {
      stopProbe = startRuntimeStatusProbe(client, (updated) => {
        try {
          publish(checkHostCompatibility(updated))
        } catch {
          publish(null)
        }
      })
    }
  })
  return {
    client,
    clientId,
    host: {
      id: profile.id,
      name: profile.personalName || machineName || profile.name,
      personalName: profile.personalName,
      lastKnownMachineName: machineName || undefined,
      lastKnownHostPlatform: status.hostPlatform,
      endpoint: profile.endpoint,
      lastConnected: Date.now()
    },
    dispose() {
      stopListening()
      stopProbe?.()
      listeners.clear()
      release()
    },
    readStatus: () => current,
    subscribeStatus(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
}

export async function connectHarmonyHost(offer: PairingOffer): Promise<void> {
  if (offer.scope === 'runtime') {
    throw new HarmonyConnectionError('invalidLink')
  }
  // Resolve the host ID and finish saving its token before another attempt can pair the same key.
  await runKeyedSerializedOperation(pairingPublicKeys, offer.publicKeyB64, () =>
    pairDirectHost(offer)
  )
}

async function pairDirectHost(offer: PairingOffer): Promise<void> {
  const identity = await resolvePairingHostIdentity(offer.publicKeyB64, crypto.randomUUID())
  const credential = validateHarmonyCredential({
    id: identity.id,
    endpoint: offer.endpoint,
    deviceToken: offer.deviceToken,
    publicKeyB64: offer.publicKeyB64
  })
  if (!credential) {
    throw new HarmonyConnectionError('invalidDirectAddress')
  }
  const candidate = createStableLogicalRpcClient(
    connect(credential.endpoint, credential.deviceToken, credential.publicKeyB64, {
      createSocket: createHarmonySocket
    }),
    classifyRemotePairingHostname(new URL(credential.endpoint).hostname) === 'tailscale'
      ? 'tailscale'
      : 'lan'
  )
  try {
    const status = await readCompatibleStatus(candidate)
    const deviceToken = await exchangePairingTicket({
      client: candidate,
      status,
      ticket: credential.deviceToken,
      log: () => {}
    })
    const machineName = status.machineName?.trim().slice(0, 128)
    const profile: HostProfile = {
      ...credential,
      name: machineName || identity.name,
      lastKnownMachineName: machineName || undefined,
      lastKnownHostPlatform: status.hostPlatform,
      deviceToken,
      lastConnected: Date.now()
    }
    try {
      await savePairedHost(profile)
    } catch {
      throw new HarmonyConnectionError('saveFailed')
    }
  } finally {
    candidate.close()
  }
  refreshHarmonyHostClient(identity.id)
}

const legacyPairingStore = {
  readLegacy: () => requestHarmonyNative('readLegacyPairingCredential'),
  async removeLegacy() {
    await requestHarmonyNative('deleteLegacyPairingCredential')
  },
  readToken: readHostDeviceToken,
  writeToken: writeHostDeviceToken
}

export async function clearBlockedHarmonyLegacyPairing(): Promise<void> {
  try {
    await clearBlockedLegacyPairing(legacyPairingStore)
  } catch {
    throw new HarmonyConnectionError('clearLegacyFailed')
  }
}

export async function restoreHarmonyCatalog(): Promise<void> {
  try {
    await migrateLegacyPairing(legacyPairingStore)
    const hosts = await readStoredHostProfilesForMutation()
    initializeHarmonySettings(sortHostsByLastConnected(hosts).map(({ id }) => id))
    startDeviceStore()
    await loadHostCatalog()
  } catch (cause) {
    if (isHarmonyLegacyPairingBlocked(cause)) {
      throw cause
    }
    throw new HarmonyConnectionError('readFailed')
  }
}

export async function openHarmonyWorkspaceHost(hostId: string): Promise<HarmonyHost> {
  const entry = (await loadHostCatalog()).find(({ id }) => id === hostId)
  if (!entry?.profile) {
    throw new HarmonyConnectionError('readFailed')
  }
  return connectPairedHost(entry.profile)
}
