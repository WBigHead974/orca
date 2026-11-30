export type HarmonyNativeOperation =
  | 'load'
  | 'save'
  | 'clear'
  | 'copyText'
  | 'openLink'
  | 'scanPairing'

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
