import { BridgeKeyboardInsetSchema } from '../../src/mobile-web-shell/bridge/page-geometry/bridge-keyboard-inset'
import {
  BridgeSafeAreaInsetsSchema,
  sameSafeAreaInsets,
  type BridgeSafeAreaInsets
} from '../../src/mobile-web-shell/bridge/page-geometry/bridge-safe-area-insets'

export const HarmonyWindowInsetsSchema = BridgeSafeAreaInsetsSchema.extend({
  keyboardHeight: BridgeKeyboardInsetSchema
})

export type HarmonyInsetSource<T> = {
  readonly read: () => T
  readonly subscribe: (listener: (value: T) => void) => () => void
}

const ZERO: BridgeSafeAreaInsets = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 })
const safeAreaListeners = new Set<(insets: BridgeSafeAreaInsets) => void>()
const keyboardListeners = new Set<(height: number) => void>()
let safeArea: BridgeSafeAreaInsets = ZERO
let keyboardHeight = 0

export const harmonySafeAreaSource: HarmonyInsetSource<BridgeSafeAreaInsets> = {
  read: () => safeArea,
  subscribe(listener) {
    safeAreaListeners.add(listener)
    return () => {
      safeAreaListeners.delete(listener)
    }
  }
}

export const harmonyKeyboardInsetSource: HarmonyInsetSource<number> = {
  read: () => keyboardHeight,
  subscribe(listener) {
    keyboardListeners.add(listener)
    return () => {
      keyboardListeners.delete(listener)
    }
  }
}

export type HarmonyInsetPublisher = {
  readonly publishSafeAreaInsets: (insets: BridgeSafeAreaInsets) => void
  readonly publishKeyboardInset: (height: number) => void
}

// Feed a mounted page: seed its init geometry, then forward every native change for the page's lifetime.
export function publishHarmonyInsetsTo(page: HarmonyInsetPublisher): () => void {
  const stopSafeArea = harmonySafeAreaSource.subscribe(page.publishSafeAreaInsets)
  const stopKeyboard = harmonyKeyboardInsetSource.subscribe(page.publishKeyboardInset)
  return () => {
    stopSafeArea()
    stopKeyboard()
  }
}

// Native reports one payload for bars and keyboard; each set of listeners hears only its own changes.
export function applyHarmonyInsets(insets: unknown): void {
  const result = HarmonyWindowInsetsSchema.safeParse(insets)
  if (!result.success) {
    return
  }
  const { keyboardHeight: nextKeyboardHeight, ...nextSafeArea } = result.data
  if (!sameSafeAreaInsets(safeArea, nextSafeArea)) {
    safeArea = nextSafeArea
    const style = document.documentElement.style
    style.setProperty('--harmony-inset-top', `${safeArea.top}px`)
    style.setProperty('--harmony-inset-right', `${safeArea.right}px`)
    style.setProperty('--harmony-inset-bottom', `${safeArea.bottom}px`)
    style.setProperty('--harmony-inset-left', `${safeArea.left}px`)
    for (const listener of safeAreaListeners) {
      listener(safeArea)
    }
  }
  if (keyboardHeight !== nextKeyboardHeight) {
    keyboardHeight = nextKeyboardHeight
    for (const listener of keyboardListeners) {
      listener(keyboardHeight)
    }
  }
}

// Seed synchronously because native pushes only after an avoid area changes.
export function startHarmonyInsets(): void {
  window.orcaHarmonyInsets = applyHarmonyInsets
  try {
    const raw = window.OrcaHarmonyNative?.getWindowInsets?.()
    if (raw) {
      applyHarmonyInsets(JSON.parse(raw))
    }
  } catch {}
}
