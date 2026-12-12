import type { RpcClient } from '../../src/transport/rpc/rpc-client-contract'
import { useRemotePushCapableHosts } from '../../src/notifications/push-registration/use-remote-push-capable-hosts'
import { requestHarmonyNative } from '../native-request'

function probeHarmonyPush(client: RpcClient, onSupport: (supported: boolean) => void) {
  const controller = new AbortController()
  void Promise.all([
    client.sendRequest('notifications.pushAvailability', undefined, {
      timeoutMs: 5000,
      signal: controller.signal
    }),
    requestHarmonyNative('notificationPermission', false)
  ]).then(
    ([reply, permission]) => {
      if (!controller.signal.aborted) {
        const result = reply.ok ? reply.result : null
        onSupport(
          (permission === 'granted' || permission === 'disabled') &&
            typeof result === 'object' &&
            result !== null &&
            'harmonyos' in result &&
            result.harmonyos === true
        )
      }
    },
    () => {
      if (!controller.signal.aborted) {
        onSupport(false)
      }
    }
  )
  return () => controller.abort()
}

export function useHarmonyPushAvailable() {
  return useRemotePushCapableHosts(probeHarmonyPush).supported
}
