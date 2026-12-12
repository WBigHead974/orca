import { loadPushNotificationsEnabled } from '../../src/storage/preferences'
import { setRemotePushEnabled } from '../../src/notifications/push-registration'
import NotificationsScreen from '../../src/settings/notification-settings-screen'
import type { NotificationSettingsOperations } from '../../src/settings/notification-settings-operations'
import { useMobileTranslation } from '../../src/i18n/use-mobile-translation'
import { SettingsNote, SettingsScreen } from '../../src/settings/settings-screen-frame'
import { requestHarmonyNative } from '../native-request'
import { useHarmonyPushAvailable } from '../adapters/harmony-push-availability'
import { useRouter } from './harmony-router'

const operations: NotificationSettingsOperations = {
  async permission(request = false) {
    const status = await requestHarmonyNative('notificationPermission', request)
    const granted = status === 'granted'
    if (request && granted && !(await requestHarmonyNative('getPushToken'))) {
      throw new Error('HarmonyOS push registration is unavailable')
    }
    return {
      granted,
      status: status ?? 'unsupported',
      canAskAgain: !granted,
      authorizationReflectsUserChoice: granted
    }
  },
  async preference(enabled) {
    if (enabled !== undefined) {
      await setRemotePushEnabled(enabled)
    }
    return { enabled: await loadPushNotificationsEnabled() }
  }
}

export function HarmonyNotificationsSettings() {
  const router = useRouter()
  const t = useMobileTranslation()
  const available = useHarmonyPushAvailable()
  if (!available) {
    return (
      <SettingsScreen
        title={t('settings.notificationSettingsScreen.title', 'Notifications')}
        onBack={router.back}
      >
        <SettingsNote>
          {t(
            'settings.notificationSettingsScreen.harmonyUnavailable',
            'Push notifications are unavailable on the connected computers.'
          )}
        </SettingsNote>
      </SettingsScreen>
    )
  }
  return <NotificationsScreen operations={operations} onBack={router.back} />
}
