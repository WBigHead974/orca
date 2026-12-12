import type { RpcClient } from '../../src/transport/rpc/rpc-client-contract'
import { isMobileMethodUnavailableError } from '../../src/transport/rpc/mobile-method-unavailable'

// Two 15s handshake requests and a 15s capability request can run twice after a 401.
const PROBE_TIMEOUT_MS = 95_000
const RETRY_DELAYS_MS = [1_000, 5_000]

async function readHarmonyPushSupport(
  client: Pick<RpcClient, 'sendRequest'>,
  signal: AbortSignal,
  readPermission: () => Promise<string | null>
): Promise<boolean | undefined> {
  const permission = await readPermission()
  if (signal.aborted) {
    return undefined
  }
  if (permission === 'unsupported') {
    return false
  }
  if (permission !== 'granted' && permission !== 'disabled') {
    return undefined
  }
  const reply = await client.sendRequest('notifications.pushAvailability', undefined, {
    timeoutMs: PROBE_TIMEOUT_MS,
    budgetSpansConnect: true,
    failWhenDisconnected: true,
    signal
  })
  if (!reply.ok) {
    return isMobileMethodUnavailableError(reply.error.code, reply.error.message) ? false : undefined
  }
  const result = reply.result
  if (typeof result === 'object' && result !== null && 'harmonyos' in result) {
    return typeof result.harmonyos === 'boolean' ? result.harmonyos : undefined
  }
  return undefined
}

export function probeHarmonyPush(
  client: Pick<RpcClient, 'sendRequest'>,
  onSupport: (supported: boolean) => void,
  readPermission: () => Promise<string | null>
): () => void {
  const controller = new AbortController()
  let retryTimer: ReturnType<typeof setTimeout> | undefined

  async function probe(attempt: number): Promise<void> {
    const supported = await readHarmonyPushSupport(client, controller.signal, readPermission).catch(
      () => undefined
    )
    if (controller.signal.aborted) {
      return
    }
    if (supported !== undefined) {
      onSupport(supported)
      return
    }
    const delay = RETRY_DELAYS_MS[attempt]
    if (delay !== undefined) {
      retryTimer = setTimeout(() => void probe(attempt + 1), delay)
    }
  }

  void probe(0)
  return () => {
    controller.abort()
    clearTimeout(retryTimer)
  }
}
