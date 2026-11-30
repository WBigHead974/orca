import { useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import NativeConnectionLogRoute from '../app/connection-log'
import EditHostScreen from '../app/h/[hostId]/edit'
import { MobileHomeScreen } from '../src/home/MobileHomeScreen'
import { startMobileUiLanguage } from '../src/i18n/ui-language-preference'
import { subscribeMobileUiLanguage, translate } from '../src/i18n/mobile-i18n'
import { SideSafeArea } from '../src/layout/side-safe-area'
import AppearanceSettingsScreen from '../src/settings/appearance-settings-screen'
import { startMobileAppearance } from '../src/theme/mobile-appearance'
import { Alert } from './adapters/harmony-alert-host'
import { installHarmonyBackHandler } from './adapters/harmony-back-handler'
import { HarmonyRpcClientProvider } from './adapters/harmony-rpc-client-provider'
import { node } from './picker-elements'
import { HarmonyPairingScreen, isHarmonyPairingScreen } from './router/harmony-pairing-screen'
import {
  createHarmonyRouter,
  HarmonyRouteProvider,
  HarmonyRouterProvider,
  type HarmonyRouteEntry
} from './router/harmony-router'
import { renderHarmonyShellScreen } from './router/harmony-shell-screens'
import { HarmonyWorkspaceHostPicker } from './router/harmony-workspace-host-picker'
import {
  createHarmonyWorkspaceLayer,
  isHarmonyWorkspaceOverlay
} from './router/harmony-workspace-layer'
import { HarmonyWorkspaceOverlay } from './router/harmony-workspace-overlay'
import {
  clearBlockedHarmonyLegacyPairing,
  harmonyConnectionErrorMessage,
  isHarmonyLegacyPairingBlocked,
  restoreHarmonyCatalog
} from './runtime'
import { syncHarmonyWindow } from './window-chrome'
import { workspaceRoute } from './workspace-page'

const router = createHarmonyRouter({ resolveWorkspaceRoute: workspaceRoute })
const workspace = createHarmonyWorkspaceLayer(router)
const shellScreen = node('shell-screen')
const startup = node('startup')
const startupStatus = node('startup-status')
const retry = node('startup-retry', HTMLButtonElement)
const clearLegacy = node('startup-clear-legacy', HTMLButtonElement)
let closeScreen: (() => void) | undefined

function shellRouteScreen(entry: HarmonyRouteEntry) {
  if (entry.kind === 'overlay') {
    return <HarmonyWorkspaceHostPicker />
  }
  if (isHarmonyWorkspaceOverlay(entry)) {
    return <HarmonyWorkspaceOverlay workspace={workspace} entry={entry} />
  }
  if (entry.kind !== 'screen') {
    return null
  }
  const { pathname } = entry
  if (isHarmonyPairingScreen(pathname)) {
    return <HarmonyPairingScreen pathname={pathname} />
  }
  if (pathname === '/appearance-settings') {
    return <AppearanceSettingsScreen />
  }
  if (pathname === '/connection-log') {
    return <NativeConnectionLogRoute />
  }
  return pathname.startsWith('/h/') ? <EditHostScreen /> : null
}

function HarmonyApp() {
  const { stack, current } = useSyncExternalStore(router.subscribe, router.getSnapshot)
  const overlay = current.kind === 'overlay' || isHarmonyWorkspaceOverlay(current)
  const homeVisible = current.kind === 'home' || overlay
  const screen = shellRouteScreen(current)

  return (
    <HarmonyRpcClientProvider>
      <HarmonyRouterProvider router={router}>
        <div className="mobile-screen" hidden={!homeVisible} inert={current.kind !== 'home'}>
          <HarmonyRouteProvider entry={stack[0]}>
            <SideSafeArea>
              <MobileHomeScreen />
            </SideSafeArea>
          </HarmonyRouteProvider>
        </div>
        {screen && (
          <div key={current.id} className={overlay ? 'mobile-overlay' : 'mobile-screen'}>
            <HarmonyRouteProvider entry={current}>
              <SideSafeArea>{screen}</SideSafeArea>
            </HarmonyRouteProvider>
          </div>
        )}
      </HarmonyRouterProvider>
    </HarmonyRpcClientProvider>
  )
}

function showShellFault(message: string): void {
  Alert.alert(message)
}

function renderRoute(): void {
  closeScreen?.()
  closeScreen = undefined
  const entry = router.getSnapshot().current
  shellScreen.hidden = true
  if (entry.kind === 'workspace') {
    closeScreen = workspace.open(entry, showShellFault)
  } else if (entry.kind === 'screen' && shellRouteScreen(entry) === null) {
    shellScreen.hidden = false
    closeScreen = renderHarmonyShellScreen(shellScreen, entry.pathname, router)
  }
}

const root = createRoot(node('root'))

async function boot(): Promise<void> {
  retry.hidden = true
  clearLegacy.hidden = true
  startupStatus.textContent = translate('harmony.startup.loading', 'Loading…')
  await Promise.all([startMobileAppearance(), startMobileUiLanguage()])
  startupStatus.textContent = translate('harmony.startup.loading', 'Loading…')
  try {
    await restoreHarmonyCatalog()
  } catch (cause) {
    startupStatus.textContent = harmonyConnectionErrorMessage(cause)
    retry.textContent = translate('common.retry', 'Retry')
    retry.hidden = false
    clearLegacy.textContent = translate('harmony.startup.clearLegacy', 'Clear saved pairing')
    clearLegacy.hidden = !isHarmonyLegacyPairingBlocked(cause)
    return
  }
  root.render(<HarmonyApp />)
  startup.hidden = true
}

async function recoverLegacyPairing(): Promise<void> {
  retry.disabled = clearLegacy.disabled = true
  try {
    await clearBlockedHarmonyLegacyPairing()
    await boot()
  } catch (cause) {
    startupStatus.textContent = harmonyConnectionErrorMessage(cause)
  } finally {
    retry.disabled = clearLegacy.disabled = false
  }
}

retry.addEventListener('click', () => void boot())
clearLegacy.addEventListener('click', () => {
  Alert.alert(
    translate('harmony.startup.clearLegacyTitle', 'Clear saved pairing?'),
    translate(
      'harmony.startup.clearLegacyMessage',
      'You’ll need a new mobile pairing link to reconnect this computer.'
    ),
    [
      { text: translate('common.cancel', 'Cancel'), style: 'cancel' },
      {
        text: translate('harmony.startup.clearLegacy', 'Clear saved pairing'),
        style: 'destructive',
        onPress: () => void recoverLegacyPairing()
      }
    ]
  )
})
installHarmonyBackHandler({
  fallbacks: [workspace.dismissNotice, workspace.back, router.back]
})
router.subscribe(renderRoute)
subscribeMobileUiLanguage(() => {
  const current = router.getSnapshot().current
  if (current.kind === 'screen' && shellRouteScreen(current) === null) {
    renderRoute()
  }
})
syncHarmonyWindow()
void boot()
