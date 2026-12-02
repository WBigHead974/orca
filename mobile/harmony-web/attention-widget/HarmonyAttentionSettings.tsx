import { MobileSwitch } from '../../src/components/controls/MobileSwitch'
import { ListRow } from '../../src/components/list/ListGroup'
import { useMobileTranslation } from '../../src/i18n/use-mobile-translation'
import { SettingsScreen, SettingsSection } from '../../src/settings/settings-screen-frame'
import { useRouter } from '../router/harmony-router'
import { setAttentionWidgetNames, useAttentionWidgetNames } from './attention-widget-preference'

export function HarmonyAttentionSettings() {
  const t = useMobileTranslation()
  const router = useRouter()
  const showNames = useAttentionWidgetNames()
  const label = t('harmony.attentionWidget.showNames', 'Show workspace and session names')

  return (
    <SettingsScreen
      title={t('harmony.attentionWidget.settings', 'Needs You widget')}
      onBack={router.back}
    >
      <SettingsSection
        first
        footer={t(
          'harmony.attentionWidget.privacy',
          'Names can appear outside Orca when this is on. The widget updates while Orca is open and connected.'
        )}
      >
        <ListRow
          title={label}
          accessory={
            <MobileSwitch
              accessibilityLabel={label}
              value={showNames}
              onValueChange={setAttentionWidgetNames}
            />
          }
        />
      </SettingsSection>
    </SettingsScreen>
  )
}
