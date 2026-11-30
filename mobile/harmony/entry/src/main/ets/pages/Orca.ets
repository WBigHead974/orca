import { common } from '@kit.AbilityKit'
import { webview } from '@kit.ArkWeb'
import { HarmonyWebBridge } from '../web/HarmonyWebBridge'
import { interceptNavigation, PROXY_PERMISSION, servePackagedPage, SHELL_PAGE_URL } from '../web/PackagedPages'

@Entry
@Component
struct Orca {
  private controller = new webview.WebviewController()
  private bridge = new HarmonyWebBridge(this.controller, () => this.abilityContext())

  private abilityContext(): common.UIAbilityContext {
    return this.getUIContext().getHostContext() as common.UIAbilityContext
  }

  aboutToDisappear(): void {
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
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .fileAccess(false)
        .databaseAccess(false)
        .geolocationAccess(false)
        .mixedMode(MixedMode.None)
        .multiWindowAccess(false)
        .allowWindowOpenMethod(false)
        .keyboardAvoidMode(WebKeyboardAvoidMode.RESIZE_CONTENT)
        .onLoadIntercept((event) => interceptNavigation(event.data))
        .onInterceptRequest((event) => servePackagedPage(this.abilityContext().resourceManager, event.request))
        .onPermissionRequest((event) => event.request.deny())
        .onPageBegin((event) => {
          if (event.url === SHELL_PAGE_URL) {
            this.bridge.resetDocument()
          }
        })
        .onRenderExited(() => this.bridge.resetDocument())
        .javaScriptProxy({
          object: this.bridge,
          name: 'OrcaHarmonyNative',
          methodList: ['socketOpen', 'socketSend', 'socketClose', 'loadCredential', 'saveCredential',
            'clearCredential', 'copyText', 'openLink', 'scanPairing'],
          controller: this.controller,
          permission: PROXY_PERMISSION
        })
    }
    .width('100%')
    .height('100%')
  }
}
