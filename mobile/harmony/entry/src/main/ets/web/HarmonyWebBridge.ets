import { bundleManager, common } from '@kit.AbilityKit'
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
import { PhotoLibrary } from './PhotoLibrary'
import { DictationMicrophone } from './DictationMicrophone'
import { DictationRecognizer } from './DictationRecognizer'
import { listenForDictationBackground } from './DictationForeground'
import { harmonyDevicePushToken, harmonyNotificationPermission } from './PushNotifications'
import { listenForPushNotificationLaunch, takePushNotificationLaunch } from './PushNotificationLaunch'
import { requestRelayDirector } from './RelayDirector'
import { listenForAttentionLaunch, takeAttentionLaunch } from '../attention/AttentionLaunch'
import { attentionWidgetIds, refreshAttentionWidgets, writeAttentionWidget } from '../attention/AttentionWidgetStore'

type NativeOperation = 'copyText' | 'openLink' | 'scanPairing' |
  'loadHostToken' | 'saveHostToken' | 'deleteHostToken' | 'readLegacyPairingCredential' |
  'deleteLegacyPairingCredential' | 'readText' | 'loadDeviceStoreKey' | 'saveDeviceStoreKey' |
  'loadRelaySecret' | 'saveRelaySecret' | 'deleteRelaySecret' | 'resolveRelayDirector' |
  'hasAttentionWidgets' | 'syncAttentionWidget' | 'takeAttentionLaunch' |
  'pickPhotos' | 'openPhoto' | 'readPhoto' | 'releasePhoto' | 'dictationAudio' | 'dictationSpeech' |
  'notificationPermission' | 'getPushToken' | 'takePushNotificationLaunch'

const MAX_CLIPBOARD_TEXT_LENGTH = 640 * 1024

interface NativeResult {
  id: number
  operation: NativeOperation
  value?: string
  ok: boolean
}

interface AppVersion {
  versionName: string
  versionCode: number
}

export class HarmonyWebBridge {
  private readonly controller: webview.WebviewController
  private readonly sockets: HarmonySockets
  private readonly context: () => common.UIAbilityContext
  private readonly shellWindow: HarmonyWindow
  private readonly photos = new PhotoLibrary()
  private readonly speech = new DictationRecognizer()
  private readonly microphone: DictationMicrophone
  private active = true
  private document = 0
  private ready = false
  private credentialWork: Promise<void> = Promise.resolve()
  private attentionWork: Promise<void> = Promise.resolve()
  private unlistenAttention: (() => void) | undefined
  private unlistenBackground: (() => void) | undefined
  private unlistenPush: (() => void) | undefined

  constructor(controller: webview.WebviewController, context: () => common.UIAbilityContext, shellWindow: HarmonyWindow) {
    this.controller = controller
    this.context = context
    this.shellWindow = shellWindow
    this.microphone = new DictationMicrophone(
      (active) => shellWindow.keepScreenAwake(active), (pcm) => this.speech.feed(pcm)
    )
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

  getAppVersion(): string {
    if (!this.active) {
      return ''
    }
    const bundle = bundleManager.getBundleInfoForSelfSync(
      bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT
    )
    const version: AppVersion = { versionName: bundle.versionName, versionCode: bundle.versionCode }
    return JSON.stringify(version)
  }

  setSystemBarStyle(scheme: string): void {
    if (this.active && (scheme === 'light' || scheme === 'dark')) {
      this.shellWindow.setSystemBarStyle(scheme)
    }
  }

  documentReady(): void {
    this.ready = true
    this.unlistenPush?.()
    this.unlistenPush = listenForPushNotificationLaunch(() => {
      this.evaluate('window.orcaHarmonyPushNotificationLaunch?.()').catch(() => {})
    })
    this.unlistenBackground?.()
    this.unlistenBackground = listenForDictationBackground(() => {
      this.microphone.interrupt('blocked').catch(() => {})
      this.speech.reset()
    })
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

  hasAttentionWidgets(id: number): void {
    this.runNativeRequest(id, 'hasAttentionWidgets', async () =>
      String(attentionWidgetIds(this.context().filesDir).length > 0)
    ).catch(() => {})
  }

  syncAttentionWidget(id: number, payload: string): void {
    this.runNativeRequest(id, 'syncAttentionWidget', async () => {
      const filesDir = this.context().filesDir
      // A form refresh may be pending when the user revokes name visibility.
      writeAttentionWidget(filesDir, payload)
      const refresh = this.attentionWork.then(() => refreshAttentionWidgets(filesDir))
      this.attentionWork = refresh.catch(() => {})
      await refresh
      return undefined
    }).catch(() => {})
  }

  takeAttentionLaunch(id: number): void {
    this.runNativeRequest(id, 'takeAttentionLaunch', async () => takeAttentionLaunch()).catch(() => {})
  }

  scanPairing(id: number): void {
    this.runNativeRequest(id, 'scanPairing', () => scanPairingCode(this.context())).catch(() => {})
  }

  pickPhotos(id: number, limit: number): void {
    this.runNativeRequest(id, 'pickPhotos', () => this.photos.pick(limit)).catch(() => {})
  }

  openPhoto(id: number, handle: string): void {
    this.runNativeRequest(id, 'openPhoto', async () => this.photos.open(handle)).catch(() => {})
  }

  readPhoto(id: number, handle: string, offset: number, length: number): void {
    this.runNativeRequest(id, 'readPhoto', async () => this.photos.read(handle, offset, length)).catch(() => {})
  }

  releasePhoto(id: number, handle: string): void {
    this.runNativeRequest(id, 'releasePhoto', async () => {
      this.photos.release(handle)
      return undefined
    }).catch(() => {})
  }

  dictationAudio(id: number, action: string, value: number): void {
    this.runNativeRequest(id, 'dictationAudio', async () => {
      switch (action) {
        case 'start': return this.microphone.start(this.context(), value)
        case 'read': return this.microphone.read(value)
        case 'stop': return this.microphone.stop()
        default: throw new Error('Invalid microphone operation')
      }
    }).catch(() => {})
  }

  dictationSpeech(id: number, action: string, locale: string): void {
    this.runNativeRequest(id, 'dictationSpeech', async () => {
      switch (action) {
        case 'status': return this.speech.availability(locale)
        case 'start': return this.speech.start(locale)
        case 'read': return this.speech.read()
        case 'finish': return this.speech.finish()
        case 'cancel':
          this.speech.reset()
          return undefined
        default: throw new Error('Invalid speech operation')
      }
    }).catch(() => {})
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
    this.unlistenPush?.()
    this.unlistenPush = undefined
    this.unlistenAttention?.()
    this.unlistenAttention = undefined
    this.unlistenBackground?.()
    this.unlistenBackground = undefined
    this.document += 1
    this.ready = false
    this.sockets.reset()
    this.photos.reset()
    this.microphone.interrupt(null).catch(() => {})
    this.speech.reset()
  }

  notificationPermission(id: number, request: boolean): void {
    this.runNativeRequest(id, 'notificationPermission', () => harmonyNotificationPermission(this.context(), request === true)).catch(() => {})
  }

  getPushToken(id: number): void {
    this.runNativeRequest(id, 'getPushToken', harmonyDevicePushToken).catch(() => {})
  }

  takePushNotificationLaunch(id: number): void {
    this.runNativeRequest(id, 'takePushNotificationLaunch', async () => takePushNotificationLaunch()).catch(() => {})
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
