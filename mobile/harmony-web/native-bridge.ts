export type HarmonyNativeOperation =
  | 'load'
  | 'save'
  | 'clear'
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
  loadCredential(id: number): void
  saveCredential(id: number, value: string): void
  clearCredential(id: number): void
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
  triggerHaptic(kind: HarmonyHapticKind): void
  getWindowInsets(): string
  setSystemBarStyle(scheme: 'light' | 'dark'): void
}

declare global {
  interface Window {
    OrcaHarmonyNative?: HarmonyNative
    orcaHarmonyNativeResult?: (result: HarmonyNativeResult) => void
    orcaHarmonySocketEvent?: (id: number, event: HarmonySocketEvent) => void
    orcaHarmonyInsets?: (insets: HarmonyWindowInsets) => void
  }
}

export function harmonyNative(): HarmonyNative {
  if (!window.OrcaHarmonyNative) {
    throw new Error('HarmonyOS native bridge is unavailable')
  }
  return window.OrcaHarmonyNative
}
