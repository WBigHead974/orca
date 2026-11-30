import {
  PAIRING_OFFER_VERSION,
  type PairingOffer
} from '../../src/shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import { classifyRemotePairingHostname } from '../../src/shared/remote-runtime/pairing/remote-pairing-address'
import type { BridgeInitHost } from '../src/mobile-web-shell/bridge/protocol/bridge-envelope'
import { parsePairingCode } from '../src/pairing/pairing'
import { exchangePairingTicket } from '../src/pairing/pairing-ticket-exchange'
import { decodeHostStatusReply, sendHostStatusRead } from '../src/query/host-status-query'
import { evaluateCompat } from '../src/transport/connection/protocol-compat'
import { startRuntimeStatusProbe } from '../src/transport/connection/runtime-status-probe'
import { createStableLogicalRpcClient } from '../src/transport/connection/stable-logical-rpc-client'
import { decodeCanonicalBase64Bytes } from '../src/transport/encryption/base64-byte-codec'
import type { HostStatusReply } from '../src/transport/hosts/host-status-reply-schema'
import { connect } from '../src/transport/rpc/direct-rpc-connect'
import { AUTH_REJECTED } from '../src/transport/rpc/rpc-client-authentication-retry'
import type { RpcClient } from '../src/transport/rpc/rpc-client-contract'
import { requestHarmonyNative } from './native-request'
import { createHarmonySocket } from './native-websocket'

export type HarmonyHost = {
  client: RpcClient
  clientId: string
  host: BridgeInitHost
  status: HostStatusReply
  readStatus: () => HostStatusReply | null
  subscribeStatus: (listener: () => void) => () => void
}

type Credential = Pick<PairingOffer, 'endpoint' | 'deviceToken' | 'publicKeyB64'> & { id: string }

const CONNECTION_TIMEOUT_MS = 22_000

class HarmonyError extends Error {}

function localized(english: string, chinese: string): HarmonyError {
  return new HarmonyError(navigator.language.toLowerCase().startsWith('zh') ? chinese : english)
}

function readCredential(offer: PairingOffer, id: string): Credential | null {
  try {
    const endpoint = new URL(offer.endpoint)
    const hostname = endpoint.hostname.replace(/^\[|\]$/g, '')
    if (
      !['ws:', 'wss:'].includes(endpoint.protocol) ||
      !hostname ||
      ['0.0.0.0', '::'].includes(hostname) ||
      classifyRemotePairingHostname(hostname) === 'loopback' ||
      endpoint.port === '0' ||
      endpoint.username ||
      endpoint.password ||
      endpoint.hash ||
      decodeCanonicalBase64Bytes(offer.publicKeyB64)?.length !== 32
    ) {
      return null
    }
    return {
      endpoint: endpoint.href,
      publicKeyB64: offer.publicKeyB64,
      deviceToken: offer.deviceToken,
      id
    }
  } catch {
    return null
  }
}

function parseStoredCredential(raw: string): Credential | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed) || parsed.length !== 4) {
      return null
    }
    const [id, endpoint, deviceToken, publicKeyB64] = parsed
    if (
      typeof id !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(id) ||
      typeof endpoint !== 'string' ||
      typeof deviceToken !== 'string' ||
      typeof publicKeyB64 !== 'string' ||
      !deviceToken
    ) {
      return null
    }
    return readCredential({ v: PAIRING_OFFER_VERSION, endpoint, deviceToken, publicKeyB64 }, id)
  } catch {
    return null
  }
}

async function persistCredential({ id, endpoint, deviceToken, publicKeyB64 }: Credential) {
  try {
    await requestHarmonyNative('save', JSON.stringify([id, endpoint, deviceToken, publicKeyB64]))
  } catch {
    throw localized('Could not save the pairing on this device.', '无法在这台设备上保存配对。')
  }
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

async function openHost(
  credential: Credential
): Promise<{ client: RpcClient; status: HostStatusReply }> {
  let client: RpcClient | undefined
  try {
    client = createStableLogicalRpcClient(
      connect(credential.endpoint, credential.deviceToken, credential.publicKeyB64, {
        hostId: credential.id,
        createSocket: createHarmonySocket
      }),
      classifyRemotePairingHostname(new URL(credential.endpoint).hostname) === 'tailscale'
        ? 'tailscale'
        : 'lan'
    )
    const reply = await sendHostStatusRead(client, {
      timeoutMs: CONNECTION_TIMEOUT_MS,
      budgetSpansConnect: true
    })
    if (!reply.ok) {
      throw new Error(reply.error.code === 'unauthorized' ? AUTH_REJECTED : 'Status unavailable')
    }
    return { client, status: checkHostCompatibility(decodeHostStatusReply(reply)?.status ?? null) }
  } catch (error) {
    const authFailed =
      client?.getState() === 'auth-failed' ||
      (error instanceof Error && error.message === AUTH_REJECTED)
    client?.close()
    if (authFailed) {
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

function openedHost(
  credential: Credential,
  client: RpcClient,
  status: HostStatusReply
): HarmonyHost {
  const endpoint = new URL(credential.endpoint)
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
    } else if (state === 'disconnected') {
      stopListening()
    }
  })
  return {
    client,
    clientId: credential.id,
    host: {
      id: credential.id,
      name: machineName || endpoint.hostname,
      lastKnownMachineName: machineName || undefined,
      lastKnownHostPlatform: status.hostPlatform,
      endpoint: credential.endpoint,
      lastConnected: Date.now()
    },
    status,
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
  const credential = readCredential(offer, crypto.randomUUID())
  if (!credential) {
    throw localized(
      'Use a pairing link with a reachable direct address.',
      '请使用包含可直连主机地址的配对链接。'
    )
  }
  const paired = await openHost(credential)
  const token = await exchangePairingTicket({
    client: paired.client,
    status: paired.status,
    ticket: credential.deviceToken,
    log: () => {}
  })
  const stored = { ...credential, deviceToken: token }
  try {
    await persistCredential(stored)
    if (token !== credential.deviceToken) {
      paired.client.close()
      const exchanged = await openHost(stored)
      return openedHost(stored, exchanged.client, exchanged.status)
    }
    return openedHost(stored, paired.client, paired.status)
  } catch (error) {
    paired.client.close()
    throw error
  }
}

export async function restoreHarmonyHost(): Promise<HarmonyHost | null> {
  let raw: string | null
  try {
    raw = await requestHarmonyNative('load')
  } catch {
    throw localized('Could not read the saved pairing.', '无法读取已保存的配对。')
  }
  if (raw === null) {
    return null
  }
  const credential = parseStoredCredential(raw)
  if (!credential) {
    throw localized(
      'The saved pairing is invalid. Remove it and pair again.',
      '已保存的配对无效。请移除后重新配对。'
    )
  }
  const { client, status } = await openHost(credential)
  return openedHost(credential, client, status)
}

export async function clearHarmonyHost(): Promise<void> {
  try {
    await requestHarmonyNative('clear')
  } catch {
    throw localized('Could not remove the saved pairing.', '无法移除已保存的配对。')
  }
}
