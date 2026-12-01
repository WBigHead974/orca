import NativeConnectionLogRoute from '../../app/connection-log'
import { TroubleshootIssueScreen } from '../../src/diagnostics/troubleshoot-issue-screen'
import { TroubleshootView } from '../../src/diagnostics/troubleshoot-view'
import { useTroubleshootDiagnostics } from '../../src/diagnostics/use-troubleshoot-diagnostics'
import { firstParam } from '../../src/navigation/route-param-reader'
import AboutScreen from '../../src/settings/about-screen'
import { openExternalLink } from '../adapters/harmony-external-link'
import { createHarmonySocket } from '../native-websocket'
import { useLocalSearchParams, useRouter } from './harmony-router'

declare const ORCA_HARMONY_APP_VERSION: string
declare const ORCA_HARMONY_APP_BUILD: number

const diagnosticsDevice = {
  appVersion: ORCA_HARMONY_APP_VERSION,
  platform: 'HarmonyOS',
  canSubmit: false
}

export function HarmonyAboutScreen() {
  const router = useRouter()
  return (
    <AboutScreen
      onBack={router.back}
      openExternal={openExternalLink}
      versionLabel={`v${ORCA_HARMONY_APP_VERSION} (${ORCA_HARMONY_APP_BUILD})`}
    />
  )
}

export function HarmonyConnectionLogScreen() {
  return <NativeConnectionLogRoute diagnosticsDevice={diagnosticsDevice} />
}

export function HarmonyTroubleshootScreen() {
  const router = useRouter()
  const { rootRef, diagnosticStatus, checks, hostEndpoints, runDiagnostics } =
    useTroubleshootDiagnostics({
      checkInternet: false,
      createSocket: createHarmonySocket,
      platform: diagnosticsDevice.platform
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
