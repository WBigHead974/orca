import { useEffect, type ReactNode } from 'react'
import {
  RpcClientProvider,
  useRpcClientContext
} from '../../src/transport/connection/client-context'
import type { RpcClientContextValue } from '../../src/transport/connection/rpc-client-context-contract'
import type { HostClientAcquisition } from '../../src/transport/connection/host-client-acquisition-registry'
import type { HostProfile } from '../../src/host-catalog/host-profile'
import type { RpcClient } from '../../src/transport/rpc/rpc-client-contract'
import { HarmonySafeAreaProvider } from './harmony-safe-area-context'
import { OrcaQueryProvider } from '../../src/query/orca-query-provider'

let activePool: RpcClientContextValue | null = null

function HarmonyRpcPoolBridge() {
  const pool = useRpcClientContext()
  useEffect(() => {
    activePool = pool
    return () => {
      if (activePool === pool) {
        activePool = null
      }
    }
  }, [pool])
  return null
}

export function HarmonyRpcClientProvider({ children }: { children: ReactNode }) {
  return (
    <RpcClientProvider>
      <HarmonyRpcPoolBridge />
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

export function refreshHarmonyHostClient(hostId: string): void {
  void activePool?.refreshHostClient(hostId)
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
