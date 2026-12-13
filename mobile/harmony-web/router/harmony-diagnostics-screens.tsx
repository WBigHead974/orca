import NativeConnectionLogRoute from '../../app/connection-log'
import { TroubleshootIssueScreen } from '../../src/diagnostics/troubleshoot-issue-screen'
import { TroubleshootView } from '../../src/diagnostics/troubleshoot-view'
import { useTroubleshootDiagnostics } from '../../src/diagnostics/use-troubleshoot-diagnostics'
import { firstParam } from '../../src/navigation/route-param-reader'
import AboutScreen from '../../src/settings/about-screen'
import { openExternalLink } from '../adapters/harmony-external-link'
import { readHarmonyAppVersion } from '../native-bridge'
import { createHarmonySocket } from '../native-websocket'
import { useLocalSearchParams, useRouter } from './harmony-router'

const platform = 'HarmonyOS'

export function HarmonyAboutScreen() {
  const router = useRouter()
  const version = readHarmonyAppVersion()
  return (
    <AboutScreen
      onBack={router.back}
      openExternal={openExternalLink}
      versionLabel={version ? `v${version.versionName} (${version.versionCode})` : ''}
    />
  )
}

export function HarmonyConnectionLogScreen() {
  const appVersion = readHarmonyAppVersion()?.versionName ?? 'unknown'
  const diagnosticsDevice = { appVersion, platform, canSubmit: false }
  return <NativeConnectionLogRoute diagnosticsDevice={diagnosticsDevice} />
}

export function HarmonyTroubleshootScreen() {
  const router = useRouter()
  const { rootRef, diagnosticStatus, checks, hostEndpoints, runDiagnostics } =
    useTroubleshootDiagnostics({
      checkInternet: false,
      createSocket: createHarmonySocket,
      platform
    })
  return (
    <TroubleshootView
      rootRef={rootRef}
      diagnosticStatus={diagnosticStatus}
      checks={checks}
      hostEndpoints={hostEndpoints}
      runDiagnostics={() => void runDiagnostics()}
      onBack={router.back}
      onConnectionLog={() => router.push('/connection-log')}
      onIssue={(id) => router.push({ pathname: '/troubleshoot-issue', params: { id } })}
      includesNotifications={false}
    />
  )
}

export function HarmonyTroubleshootIssueScreen() {
  const router = useRouter()
  const id = firstParam(useLocalSearchParams<{ id?: string }>().id)
  return <TroubleshootIssueScreen id={id} onBack={router.back} includesNotifications={false} />
}
