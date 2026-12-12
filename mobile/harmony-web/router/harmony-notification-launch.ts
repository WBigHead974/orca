import { loadHostCatalog } from '../../src/host-catalog/host-store'
import { hostStackHostRoute, hostStackRouteHref } from '../../src/navigation/host-stack-navigation'
import { resolveHostIdForFingerprint } from '../../src/notifications/payload-identity/push-host-fingerprint'
import { readOrcaPushPayload } from '../../src/notifications/payload-identity/push-payload'
import {
  getNotificationNavigationTarget,
  notificationCredentialRecoveryRoute
} from '../../src/notifications/navigation/notification-routing'
import { requestHarmonyNative } from '../native-request'
import type { HarmonyRouter } from './harmony-router'

export function installHarmonyNotificationLaunch(router: HarmonyRouter): void {
  const takeLaunch = () => {
    void requestHarmonyNative('takePushNotificationLaunch')
      .then(async (raw) => {
        if (raw === null) {
          return
        }
        const payload = readOrcaPushPayload(JSON.parse(raw))
        if (payload?.kind !== 'alert') {
          return
        }
        const hosts = await loadHostCatalog()
        const hostId = resolveHostIdForFingerprint(payload.hostFingerprint, hosts)
        const host = hosts.find((entry) => entry.id === hostId)
        if (!host) {
          return
        }
        const target = getNotificationNavigationTarget(
          { ...payload, hostId },
          {
            credentialStatusByHostId: new Map([[host.id, host.credentialStatus]])
          }
        )
        if (!target) {
          return
        }
        const recovery = notificationCredentialRecoveryRoute(target)
        router.push(
          recovery ??
            (target.sessionTarget
              ? hostStackRouteHref(target.sessionTarget)
              : hostStackHostRoute(host.id))
        )
      })
      .catch(() => {})
  }
  window.orcaHarmonyPushNotificationLaunch = takeLaunch
  takeLaunch()
}
