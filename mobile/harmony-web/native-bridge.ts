export type HarmonyCredentialOperation = 'load' | 'save' | 'clear'

export type HarmonyCredentialResult = {
  id: number
  operation: HarmonyCredentialOperation
  ok: boolean
  value?: string
}

export type HarmonySocketEvent =
  | { type: 'open' | 'error' }
  | { type: 'close'; code?: number; reason?: string }
  | { type: 'message'; payload: string; binary: boolean }

export type HarmonyNative = {
  socketOpen(id: number, url: string): void
  socketSend(id: number, payload: string, binary: boolean): void
  socketClose(id: number): void
  loadCredential(id: number): void
  saveCredential(id: number, value: string): void
  clearCredential(id: number): void
  openExternal(url: string): void
}

declare global {
  interface Window {
    OrcaHarmonyNative?: HarmonyNative
    orcaHarmonyCredential?: (result: HarmonyCredentialResult) => void
    orcaHarmonySocketEvent?: (id: number, event: HarmonySocketEvent) => void
  }
}

export function harmonyNative(): HarmonyNative {
  if (!window.OrcaHarmonyNative) {
    throw new Error('HarmonyOS native bridge is unavailable')
  }
  return window.OrcaHarmonyNative
}
