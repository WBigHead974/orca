import { useLayoutEffect, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import BrowserSettingsScreen from '../app/browser-settings'
import EditHostScreen from '../app/h/[hostId]/edit'
import NativeChatSettingsScreen from '../app/native-chat-settings'
import TerminalFontSettingsScreen from '../app/terminal-font-settings'
import TerminalKeysScreen from '../app/terminal-keys'
import TerminalSettingsScreen from '../app/terminal-settings'
import { MobileHomeScreen } from '../src/home/MobileHomeScreen'
import { startPushTokenSync } from '../src/notifications/push-registration'
import { startMobileUiLanguage } from '../src/i18n/ui-language-preference'
import { translate } from '../src/i18n/mobile-i18n'
import { SideSafeArea } from '../src/layout/side-safe-area'
import { reloadNativeChatTextSettings } from '../src/session/native-chat/preferences/native-chat-text-settings'
import AppearanceSettingsScreen from '../src/settings/appearance-settings-screen'
import { startMobileAppearance } from '../src/theme/mobile-appearance'
import { Alert } from './adapters/harmony-alert-host'
import { installHarmonyBackHandler } from './adapters/harmony-back-handler'
import { HarmonyRpcClientProvider } from './adapters/harmony-rpc-client-provider'
import { ATTENTION_HOME, installAttentionLaunch } from './attention-widget/attention-launch'
import { HarmonyAttentionList } from './attention-widget/HarmonyAttentionList'
import { HarmonyAttentionSettings } from './attention-widget/HarmonyAttentionSettings'
import { HarmonyAttentionWidgetSync } from './attention-widget/HarmonyAttentionWidgetSync'
import { node } from './shell-elements'
import {
  HarmonyAboutScreen,
  HarmonyConnectionLogScreen,
  HarmonyTroubleshootIssueScreen,
  HarmonyTroubleshootScreen
} from './router/harmony-diagnostics-screens'
import { HarmonyPairingScreen, isHarmonyPairingScreen } from './router/harmony-pairing-screen'
import {
  createHarmonyRouter,
  HarmonyRouteProvider,
  HarmonyRouterProvider,
  type HarmonyRouteEntry
} from './router/harmony-router'
import { HarmonySettingsMenu } from './router/harmony-settings-menu'
import { HarmonyNotificationsSettings } from './router/harmony-notifications-settings'
import { installHarmonyNotificationLaunch } from './router/harmony-notification-launch'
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
const startup = node('startup')
const startupStatus = node('startup-status')
const retry = node('startup-retry', HTMLButtonElement)
const clearLegacy = node('startup-clear-legacy', HTMLButtonElement)
let openWorkspace: { id: number; close: () => void } | undefined

const settingsScreens = new Map([
  ['/settings', HarmonySettingsMenu],
  ['/notifications', HarmonyNotificationsSettings],
  ['/attention-widget', HarmonyAttentionSettings],
  ['/appearance-settings', AppearanceSettingsScreen],
  ['/terminal-settings', TerminalSettingsScreen],
  ['/terminal-font-settings', TerminalFontSettingsScreen],
  ['/terminal-keys', TerminalKeysScreen],
  ['/native-chat-settings', NativeChatSettingsScreen],
  ['/browser-settings', BrowserSettingsScreen],
  ['/connection-log', HarmonyConnectionLogScreen],
  ['/troubleshoot', HarmonyTroubleshootScreen],
  ['/troubleshoot-issue', HarmonyTroubleshootIssueScreen],
  ['/about', HarmonyAboutScreen]
])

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
  const SettingsScreen = settingsScreens.get(pathname)
  if (SettingsScreen) {
    return <SettingsScreen />
  }
  return pathname.startsWith('/h/') ? <EditHostScreen /> : null
}

function HarmonyApp() {
  useLayoutEffect(startPushTokenSync, [])
  useLayoutEffect(() => {
    startup.inert = true
    startup.dataset.ready = ''
  }, [])
  const { stack, current } = useSyncExternalStore(router.subscribe, router.getSnapshot)
  const attention = stack[0].href === ATTENTION_HOME
  const overlay = current.kind === 'overlay' || isHarmonyWorkspaceOverlay(current)
  const homeVisible = current.kind === 'home' || overlay
  const screen = shellRouteScreen(current)

  return (
    <HarmonyRpcClientProvider>
      <HarmonyRouterProvider router={router}>
        <div className="mobile-screen" hidden={!homeVisible} inert={current.kind !== 'home'}>
          <HarmonyRouteProvider entry={stack[0]}>
            <SideSafeArea>
              <MobileHomeScreen
                showHomeContent={!attention}
                keepAgentStatusLive
                renderAgentStatus={(data, handlers) => (
                  <>
                    <HarmonyAttentionWidgetSync data={data} />
                    {attention && (
                      <HarmonyAttentionList
                        data={data}
                        handlers={handlers}
                        active={current.kind === 'home'}
                      />
                    )}
                  </>
                )}
              />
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
  const { current, stack } = router.getSnapshot()
  // Keep the same page while settings cover it so its live state and bridge stay available.
  let index = stack.length - 1
  while (index > 0 && settingsScreens.has(stack[index].pathname)) {
    index--
  }
  const entry = stack[index]
  if (entry.id !== openWorkspace?.id) {
    openWorkspace?.close()
    openWorkspace = undefined
    if (entry.kind === 'workspace') {
      openWorkspace = { id: entry.id, close: workspace.open(entry, showShellFault) }
    }
  }
  workspace.setCovered(entry.id !== current.id)
}

const root = createRoot(node('root'))

async function boot(): Promise<void> {
  retry.hidden = true
  clearLegacy.hidden = true
  startupStatus.textContent = translate('harmony.startup.loading', 'Loading…')
  try {
    await Promise.all([startMobileAppearance(), startMobileUiLanguage()])
    startupStatus.textContent = translate('harmony.startup.loading', 'Loading…')
    await restoreHarmonyCatalog()
    await reloadNativeChatTextSettings()
  } catch (cause) {
    delete startup.dataset.splash
    startupStatus.textContent = harmonyConnectionErrorMessage(cause)
    retry.textContent = translate('common.retry', 'Retry')
    retry.hidden = false
    clearLegacy.textContent = translate('harmony.startup.clearLegacy', 'Clear saved pairing')
    clearLegacy.hidden = !isHarmonyLegacyPairingBlocked(cause)
    return
  }
  root.render(<HarmonyApp />)
  installHarmonyNotificationLaunch(router)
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
  fallbacks: [
    workspace.dismissNotice,
    workspace.back,
    router.back,
    () => router.getSnapshot().current.href === ATTENTION_HOME && router.replace('/')
  ]
})
router.subscribe(renderRoute)
installAttentionLaunch(router)
syncHarmonyWindow()
void boot()
