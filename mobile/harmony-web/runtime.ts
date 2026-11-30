import {
  loadHostCatalog,
  removeHost,
  resolvePairingHostIdentity,
  savePairedHost
} from '../src/host-catalog/host-store'
import type { HostProfile } from '../src/host-catalog/host-profile'
import { readStoredHostProfilesForMutation } from '../src/host-catalog/host-metadata-store'
import { classifyRemotePairingHostname } from '../../src/shared/remote-runtime/pairing/remote-pairing-address'
import type { BridgeInitHost } from '../src/mobile-web-shell/bridge/protocol/bridge-envelope'
import { parsePairingCode } from '../src/pairing/pairing'
import { exchangePairingTicket } from '../src/pairing/pairing-ticket-exchange'
import { decodeHostStatusReply, sendHostStatusRead } from '../src/query/host-status-query'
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
import { migrateLegacyPairing } from './adapters/harmony-legacy-migration'
import { processDeviceStore, startDeviceStore } from './adapters/harmony-device-store'
import {
  readHostDeviceToken,
  writeHostDeviceToken
} from './adapters/harmony-host-device-token-store'
import {
  acquireHarmonyHostClient,
  forgetHarmonyHostClient,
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

let selectedHostId: string | null = null

const CONNECTION_TIMEOUT_MS = 22_000

class HarmonyError extends Error {}

function localized(english: string, chinese: string): HarmonyError {
  return new HarmonyError(navigator.language.toLowerCase().startsWith('zh') ? chinese : english)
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
    throw localized('Update Orca on this phone to connect.', '请更新手机上的 Orca 后再连接。')
  }
  throw localized('Update Orca on the paired host to connect.', '请更新主机上的 Orca 后再连接。')
}

async function readCompatibleStatus(client: RpcClient): Promise<HostStatusReply> {
  try {
    const reply = await sendHostStatusRead(client, {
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
      throw localized(
        'Pairing was refused. Create a new mobile pairing link.',
        '配对被拒绝。请生成新的移动端配对链接。'
      )
    }
    if (error instanceof HarmonyError) {
      throw error
    }
    throw localized(
      'Could not reach the Orca host. Check the address and network, then retry.',
      '无法连接 Orca 主机。请检查地址和网络后重试。'
    )
  }
}

async function connectPairedHost(profile: HostProfile): Promise<HarmonyHost> {
  const acquisition = {}
  const { client, clientId } = await acquireHarmonyHostClient(profile, acquisition).catch(() => {
    throw localized(
      'Could not reach the Orca host. Check the address and network, then retry.',
      '无法连接 Orca 主机。请检查地址和网络后重试。'
    )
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

export async function connectHarmonyHost(code: string): Promise<HarmonyHost> {
  const offer = parsePairingCode(code)
  if (!offer || offer.scope === 'runtime') {
    throw localized('Enter an Orca mobile pairing link.', '请输入 Orca 移动端配对链接。')
  }
  const identity = await resolvePairingHostIdentity(offer.publicKeyB64, crypto.randomUUID())
  const credential = validateHarmonyCredential({
    id: identity.id,
    endpoint: offer.endpoint,
    deviceToken: offer.deviceToken,
    publicKeyB64: offer.publicKeyB64
  })
  if (!credential) {
    throw localized(
      'Use a pairing link with a reachable direct address.',
      '请使用包含可直连主机地址的配对链接。'
    )
  }
  const candidate = createStableLogicalRpcClient(
    connect(credential.endpoint, credential.deviceToken, credential.publicKeyB64, {
      createSocket: createHarmonySocket
    }),
    classifyRemotePairingHostname(new URL(credential.endpoint).hostname) === 'tailscale'
      ? 'tailscale'
      : 'lan'
  )
  let profile: HostProfile
  try {
    const status = await readCompatibleStatus(candidate)
    const deviceToken = await exchangePairingTicket({
      client: candidate,
      status,
      ticket: credential.deviceToken,
      log: () => {}
    })
    const machineName = status.machineName?.trim().slice(0, 128)
    profile = {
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
      throw localized('Could not save the pairing on this device.', '无法在这台设备上保存配对。')
    }
  } finally {
    candidate.close()
  }
  selectedHostId = profile.id
  forgetHarmonyHostClient(profile.id)
  const entry = (await loadHostCatalog()).find(({ id }) => id === profile.id)
  if (!entry?.profile) {
    throw localized('Could not read the saved pairing.', '无法读取已保存的配对。')
  }
  return connectPairedHost(entry.profile)
}

export async function restoreHarmonyHost(): Promise<HarmonyHost | null> {
  try {
    const migratedId = await migrateLegacyPairing({
      readLegacy: () => requestHarmonyNative('readLegacyPairingCredential'),
      removeLegacy: async () => {
        await requestHarmonyNative('deleteLegacyPairingCredential')
      },
      readToken: readHostDeviceToken,
      writeToken: writeHostDeviceToken
    })
    await readStoredHostProfilesForMutation()
    startDeviceStore()
    const catalog = await loadHostCatalog()
    const entry =
      catalog.find(({ id }) => id === (migratedId ?? selectedHostId)) ??
      catalog.reduce<(typeof catalog)[number] | undefined>(
        (latest, host) => (!latest || host.lastConnected > latest.lastConnected ? host : latest),
        undefined
      )
    selectedHostId = entry?.id ?? null
    if (!entry) {
      return null
    }
    if (entry.profile) {
      return await connectPairedHost(entry.profile)
    }
  } catch (error) {
    if (error instanceof HarmonyError) {
      throw error
    }
  }
  throw localized('Could not read the saved pairing.', '无法读取已保存的配对。')
}

export async function clearHarmonyHost(): Promise<void> {
  try {
    if (selectedHostId === null) {
      await requestHarmonyNative('deleteLegacyPairingCredential')
      return
    }
    const hostId = selectedHostId
    await removeHost(hostId)
    forgetHarmonyHostClient(hostId)
    const store = processDeviceStore()
    store.fenceHostCache(hostId, true)
    void store.wipeHost(hostId).catch(() => undefined)
    selectedHostId = null
  } catch {
    throw localized('Could not remove the saved pairing.', '无法移除已保存的配对。')
  }
}
