import { common } from '@kit.AbilityKit'
import { url } from '@kit.ArkTS'
import { webview } from '@kit.ArkWeb'
import { pasteboard } from '@kit.BasicServicesKit'
import { HarmonySocketEvent, HarmonySockets } from './HarmonySockets'
import { deletePairingCredential, readPairingCredential, writePairingCredential } from './PairingCredential'
import { scanPairingCode } from './PairingScanner'

type NativeOperation = 'load' | 'save' | 'clear' | 'copyText' | 'openLink' | 'scanPairing'

interface NativeResult {
  id: number
  operation: NativeOperation
  value?: string
  ok: boolean
}

export class HarmonyWebBridge {
  private readonly controller: webview.WebviewController
  private readonly sockets: HarmonySockets
  private readonly context: () => common.UIAbilityContext
  private active = true
  private document = 0
  private credentialWork: Promise<void> = Promise.resolve()

  constructor(controller: webview.WebviewController, context: () => common.UIAbilityContext) {
    this.controller = controller
    this.context = context
    this.sockets = new HarmonySockets((id, event) => {
      this.deliverSocketEvent(id, event)
    })
  }

  socketOpen(id: number, address: string): void {
    if (this.active) {
      this.sockets.open(id, address)
    }
  }

  socketSend(id: number, payload: string, binary: boolean): void {
    if (this.active) {
      this.sockets.send(id, payload, binary)
    }
  }

  socketClose(id: number): void {
    if (this.active) {
      this.sockets.close(id)
    }
  }

  loadCredential(id: number): void {
    this.queueCredential(id, 'load', readPairingCredential)
  }

  saveCredential(id: number, ticket: string): void {
    this.queueCredential(id, 'save', async () => {
      await writePairingCredential(ticket)
      return undefined
    })
  }

  clearCredential(id: number): void {
    this.queueCredential(id, 'clear', async () => {
      await deletePairingCredential()
      return undefined
    })
  }

  copyText(id: number, text: string): void {
    this.runNativeRequest(id, 'copyText', async () => {
      if (typeof text !== 'string' || text.length > 640 * 1024) {
        throw new Error('Invalid clipboard text')
      }
      const data = pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, text)
      await pasteboard.getSystemPasteboard().setData(data)
      return undefined
    }).catch(() => {})
  }

  openLink(id: number, address: string): void {
    this.runNativeRequest(id, 'openLink', async () => {
      if (typeof address !== 'string' || address.length > 16 * 1024 ||
        !/^https?:\/\//i.test(address) || /[\x00-\x20\x7f\\]/.test(address)) {
        throw new Error('Invalid external URL')
      }
      const parsed = url.URL.parseURL(address)
      if (!parsed.hostname || parsed.username || parsed.password) {
        throw new Error('Invalid external URL')
      }
      await this.context().openLink(parsed.toString(), { appLinkingOnly: false })
      return undefined
    }).catch(() => {})
  }

  scanPairing(id: number): void {
    this.runNativeRequest(id, 'scanPairing', () => scanPairingCode(this.context())).catch(() => {})
  }

  back(): void {
    const document = this.document
    this.evaluate('Boolean(window.orcaHarmonyBack?.())').then((handled) => {
      if (this.active && document === this.document && handled !== 'true') {
        return this.context().moveAbilityToBackground()
      }
      return undefined
    }).catch(() => {})
  }

  resetDocument(): void {
    this.document += 1
    this.sockets.reset()
  }

  dispose(): void {
    this.active = false
    this.resetDocument()
  }

  private queueCredential(
    id: number,
    operation: NativeOperation,
    run: () => Promise<string | undefined>
  ): void {
    const document = this.document
    this.credentialWork = this.credentialWork.then(() => {
      if (document === this.document) {
        return this.runNativeRequest(id, operation, run)
      }
      return undefined
    }).catch(() => {})
  }

  private async runNativeRequest(id: number, operation: NativeOperation, run: () => Promise<string | undefined>): Promise<void> {
    if (!this.active || !Number.isSafeInteger(id) || id < 1) {
      return
    }
    const document = this.document
    const result: NativeResult = { id, operation, ok: false }
    try {
      result.value = await run()
      result.ok = true
    } catch {}
    if (this.active && document === this.document) {
      await this.evaluate(`window.orcaHarmonyNativeResult?.(${scriptValue(JSON.stringify(result))})`)
    }
  }

  private deliverSocketEvent(id: number, event: HarmonySocketEvent): void {
    if (this.active) {
      this.evaluate(`window.orcaHarmonySocketEvent?.(${id},${scriptValue(JSON.stringify(event))})`).catch(() => {})
    }
  }

  private async evaluate(source: string): Promise<string> {
    return this.controller.runJavaScript(source)
  }
}

function scriptValue(json: string): string {
  return json.replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
}
