import SettingsMenuScreen from '../../src/settings/settings-menu-screen'
import { openExternalLink } from '../adapters/harmony-external-link'
import { useRouter } from './harmony-router'

declare const ORCA_HARMONY_APP_VERSION: string

export function HarmonySettingsMenu() {
  const router = useRouter()
  return (
    <SettingsMenuScreen
      push={router.push}
      onBack={router.back}
      openExternal={openExternalLink}
      aboutValue={ORCA_HARMONY_APP_VERSION}
      capabilities={{ notifications: false, voice: false }}
    />
  )
}
