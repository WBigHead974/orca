import { common } from '@kit.AbilityKit'
import { webview } from '@kit.ArkWeb'
import { HarmonyWebBridge } from '../web/HarmonyWebBridge'
import { HarmonyWindow } from '../web/HarmonyWindow'
import { interceptNavigation, PROXY_PERMISSION, servePackagedPage, SHELL_PAGE_URL } from '../web/PackagedPages'

@Entry
@Component
struct Orca {
  private controller = new webview.WebviewController()
  private shellWindow: HarmonyWindow = new HarmonyWindow(
    (pixels: number): number => this.getUIContext().px2vp(pixels),
    (): void => this.bridge.publishInsets()
  )
  private bridge: HarmonyWebBridge = new HarmonyWebBridge(this.controller, () => this.abilityContext(), this.shellWindow)

  private abilityContext(): common.UIAbilityContext {
    return this.getUIContext().getHostContext() as common.UIAbilityContext
  }

  aboutToAppear(): void {
    this.shellWindow.attach(this.abilityContext()).catch(() => {})
  }

  aboutToDisappear(): void {
    this.shellWindow.dispose()
    this.bridge.dispose()
  }

  onBackPress(): boolean {
    this.bridge.back()
    return true
  }

  build() {
    Column() {
      Web({ src: SHELL_PAGE_URL, controller: this.controller })
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.start_window_background'))
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .fileAccess(false)
        .databaseAccess(false)
        .geolocationAccess(false)
        .mixedMode(MixedMode.None)
        .multiWindowAccess(false)
        .allowWindowOpenMethod(false)
        // Orca lifts input controls using the native inset, so ArkWeb must keep both viewports stable.
        .keyboardAvoidMode(WebKeyboardAvoidMode.OVERLAYS_CONTENT)
        .onLoadIntercept((event) => interceptNavigation(event.data))
        .onInterceptRequest((event) => servePackagedPage(this.abilityContext().resourceManager, event.request))
        .onPermissionRequest((event) => event.request.deny())
        .onPageBegin((event) => {
          if (event.url === SHELL_PAGE_URL) {
            this.bridge.resetDocument()
          }
        })
        .onPageEnd((event) => {
          if (event.url === SHELL_PAGE_URL) {
            this.bridge.documentReady()
          }
        })
        .onRenderExited(() => this.bridge.resetDocument())
        .javaScriptProxy({
          object: this.bridge,
          name: 'OrcaHarmonyNative',
          methodList: ['socketOpen', 'socketSend', 'socketClose', 'copyText', 'openLink', 'scanPairing',
            'loadHostToken', 'saveHostToken',
            'deleteHostToken', 'readLegacyPairingCredential', 'deleteLegacyPairingCredential',
            'getAppVersion', 'getWindowInsets', 'setSystemBarStyle', 'readText', 'triggerHaptic',
            'loadDeviceStoreKey', 'saveDeviceStoreKey',
            'loadRelaySecret', 'saveRelaySecret', 'deleteRelaySecret', 'resolveRelayDirector',
            'hasAttentionWidgets', 'syncAttentionWidget', 'takeAttentionLaunch',
            'pickPhotos', 'openPhoto', 'readPhoto', 'releasePhoto', 'dictationAudio', 'dictationSpeech',
            'notificationPermission', 'getPushToken', 'takePushNotificationLaunch'],
          controller: this.controller,
          permission: PROXY_PERMISSION
        })
    }
    .width('100%')
    .height('100%')
  }
}
