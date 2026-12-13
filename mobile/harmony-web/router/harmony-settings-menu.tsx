import { PanelsTopLeft } from 'lucide-react-native'
import { useMobileTranslation } from '../../src/i18n/use-mobile-translation'
import { MobileSettingsSection } from '../../src/settings/mobile-settings-menu'
import SettingsMenuScreen from '../../src/settings/settings-menu-screen'
import { openExternalLink } from '../adapters/harmony-external-link'
import { useHarmonyPushAvailable } from '../adapters/harmony-push-availability'
import { readHarmonyAppVersion } from '../native-bridge'
import { useRouter } from './harmony-router'

export function HarmonySettingsMenu() {
  const router = useRouter()
  const t = useMobileTranslation()
  const notifications = useHarmonyPushAvailable()
  return (
    <SettingsMenuScreen
      push={router.push}
      onBack={router.back}
      openExternal={openExternalLink}
      aboutValue={readHarmonyAppVersion()?.versionName}
      capabilities={{ notifications, voice: false }}
    >
      <MobileSettingsSection
        items={[
          {
            id: 'attentionWidget',
            label: t('harmony.attentionWidget.settings', 'Needs You widget'),
            icon: PanelsTopLeft,
            onPress: () => router.push('/attention-widget')
          }
        ]}
      />
    </SettingsMenuScreen>
  )
}
