export type HarmonyNativeOperation =
  | 'copyText'
  | 'openLink'
  | 'scanPairing'
  | 'loadHostToken'
  | 'saveHostToken'
  | 'deleteHostToken'
  | 'readLegacyPairingCredential'
  | 'deleteLegacyPairingCredential'
  | 'readText'
  | 'loadDeviceStoreKey'
  | 'saveDeviceStoreKey'
  | 'loadRelaySecret'
  | 'saveRelaySecret'
  | 'deleteRelaySecret'
  | 'resolveRelayDirector'
  | 'hasAttentionWidgets'
  | 'syncAttentionWidget'
  | 'takeAttentionLaunch'
  | 'pickPhotos'
  | 'openPhoto'
  | 'readPhoto'
  | 'releasePhoto'
  | 'dictationAudio'
  | 'dictationSpeech'
  | 'notificationPermission'
  | 'getPushToken'
  | 'takePushNotificationLaunch'

export type HarmonyNativeResult = {
  id: number
  operation: HarmonyNativeOperation
  ok: boolean
  value?: string
}

export type HarmonySocketEvent =
  | { type: 'open' | 'error' }
  | { type: 'close'; code?: number; reason?: string }
  | { type: 'message'; payload: string; binary: boolean }

export type HarmonyWindowInsets = {
  top: number
  right: number
  bottom: number
  left: number
  keyboardHeight: number
}

type HarmonyAppVersion = { versionName: string; versionCode: number }

export type HarmonyHapticKind =
  | 'selection'
  | 'light'
  | 'medium'
  | 'heavy'
  | 'success'
  | 'warning'
  | 'error'

export type HarmonyNative = {
  socketOpen(id: number, url: string): void
  socketSend(id: number, payload: string, binary: boolean): void
  socketClose(id: number): void
  copyText(id: number, text: string): void
  openLink(id: number, url: string): void
  scanPairing(id: number): void
  loadHostToken(id: number, hostId: string): void
  saveHostToken(id: number, hostId: string, token: string): void
  deleteHostToken(id: number, hostId: string): void
  readLegacyPairingCredential(id: number): void
  deleteLegacyPairingCredential(id: number): void
  readText(id: number): void
  loadDeviceStoreKey(id: number): void
  saveDeviceStoreKey(id: number, key: string): void
  loadRelaySecret(id: number, key: string): void
  saveRelaySecret(id: number, key: string, value: string): void
  deleteRelaySecret(id: number, key: string): void
  resolveRelayDirector(id: number, endpoint: string, body: string, timeoutMs: number): void
  hasAttentionWidgets(id: number): void
  syncAttentionWidget(id: number, payload: string): void
  takeAttentionLaunch(id: number): void
  pickPhotos(id: number, limit: number): void
  openPhoto(id: number, handle: string): void
  readPhoto(id: number, handle: string, offset: number, length: number): void
  releasePhoto(id: number, handle: string): void
  dictationAudio(id: number, action: string, value: number): void
  dictationSpeech(id: number, action: string, locale: string): void
  notificationPermission(id: number, request: boolean): void
  getPushToken(id: number): void
  takePushNotificationLaunch(id: number): void
  triggerHaptic(kind: HarmonyHapticKind): void
  getAppVersion(): string
  getWindowInsets(): string
  setSystemBarStyle(scheme: 'light' | 'dark'): void
}

declare global {
  interface Window {
    OrcaHarmonyNative?: HarmonyNative
    orcaHarmonyNativeResult?: (result: HarmonyNativeResult) => void
    orcaHarmonySocketEvent?: (id: number, event: HarmonySocketEvent) => void
    orcaHarmonyInsets?: (insets: HarmonyWindowInsets) => void
    orcaHarmonyAttentionLaunch?: () => void
    orcaHarmonyPushNotificationLaunch?: () => void
  }
}

export function harmonyNative(): HarmonyNative {
  if (!window.OrcaHarmonyNative) {
    throw new Error('HarmonyOS native bridge is unavailable')
  }
  return window.OrcaHarmonyNative
}

export function readHarmonyAppVersion(): HarmonyAppVersion | undefined {
  try {
    const raw = window.OrcaHarmonyNative?.getAppVersion?.()
    if (raw) {
      const version: Partial<HarmonyAppVersion> | null = JSON.parse(raw)
      if (
        version &&
        typeof version.versionName === 'string' &&
        typeof version.versionCode === 'number' &&
        Number.isInteger(version.versionCode)
      ) {
        return { versionName: version.versionName, versionCode: version.versionCode }
      }
    }
  } catch {
    return undefined
  }
  return undefined
}
