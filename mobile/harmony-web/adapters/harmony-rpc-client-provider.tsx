import { useEffect, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  RpcClientProvider,
  useRpcClientContext
} from '../../src/transport/connection/client-context'
import type { RpcClientContextValue } from '../../src/transport/connection/rpc-client-context-contract'
import type { HostClientAcquisition } from '../../src/transport/connection/host-client-acquisition-registry'
import type { ConnectionState } from '../../src/transport/connection/connection-state'
import type { HostProfile } from '../../src/host-catalog/host-profile'
import type { RpcClient } from '../../src/transport/rpc/rpc-client-contract'
import { watchHostRevocation } from '../../src/transport/connection/host-revocation-watch'
import { setKeptBotsRevoked } from '../../src/bots/kept-server-bot-listings'
import { setHostPairingRefused } from '../../src/host-descriptors/direct-pairing-installations'
import { processDeviceStore } from './harmony-device-store'
import { HarmonySafeAreaProvider } from './harmony-safe-area-context'
import { OrcaQueryProvider } from '../../src/query/orca-query-provider'

let activePool: RpcClientContextValue | null = null
let poolMount: Promise<RpcClientContextValue> | null = null

function HarmonyRpcPoolBridge({ ready }: { ready?: (pool: RpcClientContextValue) => void }) {
  const pool = useRpcClientContext()
  useEffect(() => {
    activePool = pool
    ready?.(pool)
    return () => {
      if (activePool === pool) {
        activePool = null
      }
    }
  }, [pool, ready])
  useEffect(() => watchHarmonyHostRevocations(pool), [pool])
  return null
}

function watchHarmonyHostRevocations(pool: RpcClientContextValue): () => void {
  const watches = new Map<RpcClient, () => void>()
  const syncWatches = () => {
    const clients = pool.getAllClients()
    const current = new Set(clients.map(({ client }) => client))
    for (const [client, stop] of watches) {
      if (!current.has(client)) {
        stop()
        watches.delete(client)
      }
    }
    for (const { hostId, client } of clients) {
      if (watches.has(client)) {
        continue
      }
      const { getActivePath, onConnectionPathChange } = client
      if (!getActivePath || !onConnectionPathChange) {
        continue
      }
      const watch = watchHostRevocation(
        {
          getState: client.getState,
          onStateChange: client.onStateChange,
          getActivePath,
          isPairingRejected: () => pool.isPairingRejected(hostId),
          onConnectionPathChange
        },
        (revoked) => {
          applyHarmonyHostRevocation(hostId, revoked)
        }
      )
      watches.set(client, watch)
    }
  }
  const unsubscribeAll = pool.subscribeAllHosts(syncWatches)
  syncWatches()
  return () => {
    unsubscribeAll()
    for (const stop of watches.values()) {
      stop()
    }
    watches.clear()
  }
}

function applyHarmonyHostRevocation(hostId: string, revoked: boolean): void {
  const store = processDeviceStore()
  store.fenceHostCache(hostId, revoked)
  setKeptBotsRevoked(hostId, revoked)
  setHostPairingRefused(hostId, revoked)
  if (revoked) {
    void store.wipeHost(hostId, ['cache']).catch(() => undefined)
  }
}

export function mountHarmonyRpcPool(): Promise<RpcClientContextValue> {
  poolMount ??= new Promise((ready, reject) => {
    const container = document.createElement('div')
    container.hidden = true
    document.body.append(container)
    createRoot(container, { onUncaughtError: reject }).render(
      <HarmonyRpcClientProvider ready={ready}>{null}</HarmonyRpcClientProvider>
    )
  })
  return poolMount
}

export function HarmonyRpcClientProvider({
  children,
  ready
}: {
  children: ReactNode
  ready?: (pool: RpcClientContextValue) => void
}) {
  return (
    <RpcClientProvider>
      <HarmonyRpcPoolBridge ready={ready} />
      <HarmonySafeAreaProvider>
        <OrcaQueryProvider>{children}</OrcaQueryProvider>
      </HarmonySafeAreaProvider>
    </RpcClientProvider>
  )
}

export function acquireHarmonyHostClient(
  host: HostProfile,
  acquisition: HostClientAcquisition
): Promise<{ client: RpcClient; clientId: string }> {
  if (!activePool) {
    return Promise.reject(new Error('Harmony RPC pool is not mounted'))
  }
  const pool = activePool
  pool.primeHosts([host])
  const client = pool.acquire(host.id, acquisition, host)
  if (client) {
    return Promise.resolve({
      client,
      clientId: harmonyClientId(client)
    })
  }
  return new Promise((resolve, reject) => {
    let unsubscribe = () => {}
    const timeout = window.setTimeout(() => {
      unsubscribe()
      pool.release(host.id, acquisition)
      reject(new Error('Timed out connecting to the Orca host'))
    }, 22_000)
    unsubscribe = pool.subscribeHostState(host.id, (state) => {
      const connected = pool.getAllClients().find((entry) => entry.hostId === host.id)?.client
      if (connected) {
        window.clearTimeout(timeout)
        unsubscribe()
        resolve({
          client: connected,
          clientId: harmonyClientId(connected)
        })
      } else if (state === 'disconnected') {
        window.clearTimeout(timeout)
        unsubscribe()
        pool.release(host.id, acquisition)
        reject(
          new Error(
            pool.isPairingRejected(host.id)
              ? 'Pairing was refused'
              : 'Could not reach the Orca host'
          )
        )
      }
    })
  })
}

export function releaseHarmonyHostClient(
  host: HostProfile,
  acquisition: HostClientAcquisition
): void {
  activePool?.release(host.id, acquisition)
}

export function forgetHarmonyHostClient(hostId: string): void {
  activePool?.forgetHostClient(hostId)
}

export function watchHarmonyHostState(
  hostId: string,
  listener: (state: ConnectionState) => void
): () => void {
  const pool = activePool
  listener(pool?.getState(hostId) ?? 'disconnected')
  return pool?.subscribeHostState(hostId, listener) ?? (() => {})
}

const clientIds = new WeakMap<RpcClient, string>()
function harmonyClientId(client: RpcClient): string {
  let clientId = clientIds.get(client)
  if (!clientId) {
    clientId = crypto.randomUUID()
    clientIds.set(client, clientId)
  }
  return clientId
}
