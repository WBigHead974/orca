import { useState, type ReactNode } from 'react'
import { MessagesSquare } from 'lucide-react-native'
import { MobileSwitch } from '../components/controls/MobileSwitch'
import { ListRow } from '../components/list/ListGroup'
import { useMobileDefaultSessionViewPreference } from '../session/use-mobile-default-session-view-preference'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { MobileSettingsSection } from './mobile-settings-menu'
import {
  mobileSettingsMenuGroups,
  type MobileSettingsCapabilities
} from './mobile-settings-menu-items'
import { SettingsNote, SettingsScreen } from './settings-screen-frame'
import { appearanceOptions } from './appearance-settings-screen'
import { useMobileAppearancePreference } from '../theme/mobile-appearance'
import { useMobileTranslation } from '../i18n/use-mobile-translation'

export default function SettingsMenuScreen({
  push,
  onBack,
  openExternal,
  aboutValue,
  capabilities,
  children
}: {
  push: (route: string) => void
  onBack: () => void
  openExternal: (url: string) => Promise<boolean>
  /** About's row value: the installed version, or that an update is out. */
  aboutValue?: string
  capabilities?: MobileSettingsCapabilities
  /** Notices that need the user, between the surfaces and help. */
  children?: ReactNode
}) {
  const t = useMobileTranslation()
  const preference = useMobileAppearancePreference()
  const [linkFailed, setLinkFailed] = useState(false)
  const [looks, surfaces, help] = mobileSettingsMenuGroups({
    push,
    openExternal: (url) => {
      setLinkFailed(false)
      void openExternal(url).then(
        (opened) => setLinkFailed(!opened),
        () => setLinkFailed(true)
      )
    },
    appearanceValue: appearanceOptions(t).find((option) => option.value === preference)?.label,
    aboutValue,
    capabilities,
    t
  })
  return (
    <SettingsScreen title={t('common.settings', 'Settings')} onBack={onBack}>
      <MobileSettingsSection first items={looks} />
      <MobileSettingsSection items={surfaces}>
        <DefaultSessionViewRow />
      </MobileSettingsSection>
      {children}
      <MobileSettingsSection items={help} />
      {linkFailed && (
        <SettingsNote error>
          {t('settings.aboutScreen.openLinkFailed', 'Could not open the link. Try again.')}
        </SettingsNote>
      )}
    </SettingsScreen>
  )
}

function DefaultSessionViewRow() {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const { defaultView, setDefaultView } = useMobileDefaultSessionViewPreference()
  const label = t('settings.nativeChatSettingsScreen.openInChat', 'Open agent sessions in chat')
  return (
    <ListRow
      title={label}
      wrapTitle
      leading={<MessagesSquare size={18} color={colors.textSecondary} />}
      accessory={
        <MobileSwitch
          accessibilityLabel={label}
          value={defaultView === 'chat'}
          onValueChange={(next) => setDefaultView(next ? 'chat' : 'terminal')}
        />
      }
    />
  )
}
