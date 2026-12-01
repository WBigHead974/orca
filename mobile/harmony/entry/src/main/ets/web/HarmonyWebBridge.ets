import { common } from '@kit.AbilityKit'
import { url } from '@kit.ArkTS'
import { webview } from '@kit.ArkWeb'
import { pasteboard } from '@kit.BasicServicesKit'
import { vibrator } from '@kit.SensorServiceKit'
import { HarmonySocketEvent, HarmonySockets } from './HarmonySockets'
import { HarmonyWindow } from './HarmonyWindow'
import {
  deleteHostToken, deleteLegacyPairingCredential, deleteRelaySecret, readDeviceStoreKey, readHostToken,
  readLegacyPairingCredential, readRelaySecret, writeDeviceStoreKey, writeHostToken, writeRelaySecret
} from './PairingCredential'
import { scanPairingCode } from './PairingScanner'
import { requestRelayDirector } from './RelayDirector'
import { agentLiveView, agentLiveViewAvailable } from './AgentLiveView'
import { listenForAttentionLaunch, takeAttentionLaunch } from '../attention/AttentionLaunch'
import { attentionWidgetIds, syncAttentionWidgets } from '../attention/AttentionWidgetStore'

type NativeOperation = 'copyText' | 'openLink' | 'scanPairing' |
  'loadHostToken' | 'saveHostToken' | 'deleteHostToken' | 'readLegacyPairingCredential' |
  'deleteLegacyPairingCredential' | 'readText' | 'loadDeviceStoreKey' | 'saveDeviceStoreKey' |
  'loadRelaySecret' | 'saveRelaySecret' | 'deleteRelaySecret' | 'resolveRelayDirector' | 'syncAgentLiveView' |
  'agentLiveViewAvailable' | 'hasAttentionWidgets' | 'syncAttentionWidget' | 'takeAttentionLaunch'

const MAX_CLIPBOARD_TEXT_LENGTH = 640 * 1024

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
  private readonly shellWindow: HarmonyWindow
  private active = true
  private document = 0
  private ready = false
  private credentialWork: Promise<void> = Promise.resolve()
  private attentionWork: Promise<void> = Promise.resolve()
  private unlistenAttention: (() => void) | undefined

  constructor(controller: webview.WebviewController, context: () => common.UIAbilityContext, shellWindow: HarmonyWindow) {
    this.controller = controller
    this.context = context
    this.shellWindow = shellWindow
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

  loadHostToken(id: number, hostId: string): void {
    this.queueCredential(id, 'loadHostToken', () => readHostToken(hostId))
  }

  saveHostToken(id: number, hostId: string, token: string): void {
    this.queueCredential(id, 'saveHostToken', async () => {
      await writeHostToken(hostId, token)
      return undefined
    })
  }

  deleteHostToken(id: number, hostId: string): void {
    this.queueCredential(id, 'deleteHostToken', async () => {
      await deleteHostToken(hostId)
      return undefined
    })
  }

  loadRelaySecret(id: number, key: string): void {
    this.queueCredential(id, 'loadRelaySecret', () => readRelaySecret(key))
  }

  saveRelaySecret(id: number, key: string, value: string): void {
    this.queueCredential(id, 'saveRelaySecret', async () => {
      await writeRelaySecret(key, value)
      return undefined
    })
  }

  deleteRelaySecret(id: number, key: string): void {
    this.queueCredential(id, 'deleteRelaySecret', async () => {
      await deleteRelaySecret(key)
      return undefined
    })
  }

  resolveRelayDirector(id: number, endpoint: string, body: string, timeoutMs: number): void {
    this.runNativeRequest(id, 'resolveRelayDirector', () => requestRelayDirector(endpoint, body, timeoutMs)).catch(() => {})
  }

  readLegacyPairingCredential(id: number): void {
    this.queueCredential(id, 'readLegacyPairingCredential', readLegacyPairingCredential)
  }

  deleteLegacyPairingCredential(id: number): void {
    this.queueCredential(id, 'deleteLegacyPairingCredential', async () => {
      await deleteLegacyPairingCredential()
      return undefined
    })
  }

  copyText(id: number, text: string): void {
    this.runNativeRequest(id, 'copyText', async () => {
      if (typeof text !== 'string' || text.length > MAX_CLIPBOARD_TEXT_LENGTH) {
        throw new Error('Invalid clipboard text')
      }
      const data = pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, text)
      await pasteboard.getSystemPasteboard().setData(data)
      return undefined
    }).catch(() => {})
  }

  loadDeviceStoreKey(id: number): void {
    this.queueCredential(id, 'loadDeviceStoreKey', readDeviceStoreKey)
  }

  saveDeviceStoreKey(id: number, key: string): void {
    this.queueCredential(id, 'saveDeviceStoreKey', () => writeDeviceStoreKey(key))
  }

  readText(id: number): void {
    this.runNativeRequest(id, 'readText', async () => {
      // Ordinary app builds can fall back to the system edit menu when direct reads are denied.
      const data = await pasteboard.getSystemPasteboard().getData()
      if (data.getPrimaryMimeType() !== pasteboard.MIMETYPE_TEXT_PLAIN) {
        return undefined
      }
      const text = data.getPrimaryText()
      if (typeof text !== 'string' || text.length > MAX_CLIPBOARD_TEXT_LENGTH) {
        return undefined
      }
      return text
    }).catch(() => {})
  }

  triggerHaptic(kind: string): void {
    if (!this.active) {
      return
    }
    const effectId = hapticEffect(kind)
    if (effectId !== undefined) {
      this.vibrate(effectId).catch(() => {})
    }
  }

  getWindowInsets(): string {
    return this.active ? JSON.stringify(this.shellWindow.readInsets()) : ''
  }

  setSystemBarStyle(scheme: string): void {
    if (this.active && (scheme === 'light' || scheme === 'dark')) {
      this.shellWindow.setSystemBarStyle(scheme)
    }
  }

  documentReady(): void {
    this.ready = true
    this.unlistenAttention?.()
    this.unlistenAttention = listenForAttentionLaunch(() => {
      this.evaluate('window.orcaHarmonyAttentionLaunch?.()').catch(() => {})
    })
    this.publishInsets()
  }

  publishInsets(): void {
    if (this.active && this.ready) {
      const insets = this.getWindowInsets()
      this.evaluate(`window.orcaHarmonyInsets?.(${scriptValue(insets)})`).catch(() => {})
    }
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

  syncAgentLiveView(id: number, payload: string): void {
    this.runNativeRequest(id, 'syncAgentLiveView', () => agentLiveView.sync(payload, this.context())).catch(() => {})
  }

  agentLiveViewAvailable(id: number): void {
    this.runNativeRequest(id, 'agentLiveViewAvailable', agentLiveViewAvailable).catch(() => {})
  }

  hasAttentionWidgets(id: number): void {
    this.runNativeRequest(id, 'hasAttentionWidgets', async () =>
      String(attentionWidgetIds(this.context().filesDir).length > 0)
    ).catch(() => {})
  }

  syncAttentionWidget(id: number, payload: string): void {
    const document = this.document
    this.attentionWork = this.attentionWork.then(() => {
      if (document === this.document) {
        return this.runNativeRequest(id, 'syncAttentionWidget', async () => {
          await syncAttentionWidgets(this.context().filesDir, payload)
          return undefined
        })
      }
      return undefined
    }).catch(() => {})
  }

  takeAttentionLaunch(id: number): void {
    this.runNativeRequest(id, 'takeAttentionLaunch', async () => takeAttentionLaunch()).catch(() => {})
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
    this.unlistenAttention?.()
    this.unlistenAttention = undefined
    this.document += 1
    this.ready = false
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

  private async vibrate(effectId: vibrator.HapticFeedback): Promise<void> {
    await vibrator.startVibration({ type: 'preset', effectId }, { usage: 'touch' })
  }
}

function hapticEffect(kind: string): vibrator.HapticFeedback | undefined {
  switch (kind) {
    case 'selection':
    case 'light':
    case 'success':
      return vibrator.HapticFeedback.EFFECT_SOFT
    case 'medium':
    case 'heavy':
      return vibrator.HapticFeedback.EFFECT_HARD
    case 'warning':
    case 'error':
      return vibrator.HapticFeedback.EFFECT_SHARP
    default:
      return undefined
  }
}

function scriptValue(json: string): string {
  return json.replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
}
