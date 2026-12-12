import { useRemotePushCapableHosts } from '../../src/notifications/push-registration/use-remote-push-capable-hosts'
import type { RpcClient } from '../../src/transport/rpc/rpc-client-contract'
import { requestHarmonyNative } from '../native-request'
import { probeHarmonyPush } from './harmony-push-availability-probe'

function startHarmonyPushProbe(client: RpcClient, onSupport: (supported: boolean) => void) {
  return probeHarmonyPush(client, onSupport, () =>
    requestHarmonyNative('notificationPermission', false)
  )
}

export function useHarmonyPushAvailable() {
  return useRemotePushCapableHosts(startHarmonyPushProbe).supported
}
