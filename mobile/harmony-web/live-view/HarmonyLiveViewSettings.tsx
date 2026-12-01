import { useState } from 'react'
import { MobileSwitch } from '../../src/components/controls/MobileSwitch'
import { ListRow } from '../../src/components/list/ListGroup'
import { useMobileTranslation } from '../../src/i18n/use-mobile-translation'
import {
  SettingsNote,
  SettingsScreen,
  SettingsSection
} from '../../src/settings/settings-screen-frame'
import { requestHarmonyNative } from '../native-request'
import { useRouter } from '../router/harmony-router'
import { setAgentLiveViewEnabled, useAgentLiveViewEnabled } from './live-view-preference'
import { setAgentLiveViewError, useAgentLiveViewError } from './live-view-status'

export function HarmonyLiveViewSettings() {
  const t = useMobileTranslation()
  const router = useRouter()
  const enabled = useAgentLiveViewEnabled()
  const error = useAgentLiveViewError()
  const [saving, setSaving] = useState(false)
  const title = t('harmony.liveView.settings', 'Live View')
  const label = t('harmony.liveView.enable', 'Show agent status')

  async function change(next: boolean): Promise<void> {
    setSaving(true)
    setAgentLiveViewError(null)
    try {
      if (next && (await requestHarmonyNative('agentLiveViewAvailable')) !== 'true') {
        setAgentLiveViewError(1003500004)
        return
      }
      setAgentLiveViewEnabled(next)
    } catch {
      setAgentLiveViewError(-1)
    } finally {
      setSaving(false)
    }
  }

  let notice: string | null = null
  if (error === 1003500004) {
    notice = t(
      'harmony.liveView.systemDisabled',
      'Turn on Live View for Orca in HarmonyOS settings.'
    )
  } else if (error === 1003500005) {
    notice = t(
      'harmony.liveView.entitlementRequired',
      'This build needs Huawei Live View access on this device.'
    )
  } else if (error !== null) {
    notice = t(
      'harmony.liveView.unavailable',
      'HarmonyOS could not update the Live View ({{code}}).',
      { code: error }
    )
  }

  return (
    <SettingsScreen title={title} onBack={router.back}>
      <SettingsSection
        first
        footer={t(
          'harmony.liveView.description',
          'Shows how many agents are running or need your attention. Updates while Orca is open and connected.'
        )}
      >
        <ListRow
          title={label}
          accessory={
            <MobileSwitch
              accessibilityLabel={label}
              value={enabled}
              disabled={saving}
              onValueChange={(next) => void change(next)}
            />
          }
        />
      </SettingsSection>
      {notice && <SettingsNote error>{notice}</SettingsNote>}
    </SettingsScreen>
  )
}
