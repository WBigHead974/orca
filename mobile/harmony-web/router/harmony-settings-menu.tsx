import { Activity, PanelsTopLeft } from 'lucide-react-native'
import { useMobileTranslation } from '../../src/i18n/use-mobile-translation'
import { MobileSettingsSection } from '../../src/settings/mobile-settings-menu'
import SettingsMenuScreen from '../../src/settings/settings-menu-screen'
import { openExternalLink } from '../adapters/harmony-external-link'
import { useRouter } from './harmony-router'

declare const ORCA_HARMONY_APP_VERSION: string

export function HarmonySettingsMenu() {
  const router = useRouter()
  const t = useMobileTranslation()
  return (
    <SettingsMenuScreen
      push={router.push}
      onBack={router.back}
      openExternal={openExternalLink}
      aboutValue={ORCA_HARMONY_APP_VERSION}
      capabilities={{ notifications: false, voice: false }}
    >
      <MobileSettingsSection
        items={[
          {
            id: 'liveView',
            label: t('harmony.liveView.settings', 'Live View'),
            icon: Activity,
            onPress: () => router.push('/live-view')
          },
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
