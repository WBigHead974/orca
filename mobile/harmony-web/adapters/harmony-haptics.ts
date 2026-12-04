import type { BridgeHapticsKind } from '../../src/mobile-web-shell/bridge/native-capabilities/bridge-haptics-notify'
import type { HarmonyHapticKind } from '../native-bridge'

const KINDS: Readonly<Record<BridgeHapticsKind, HarmonyHapticKind>> = {
  mediumImpact: 'medium',
  selection: 'selection',
  edgeBump: 'light',
  success: 'success',
  error: 'error'
}

export function triggerMediumImpact(): void {
  trigger('mediumImpact')
}

export function triggerSelection(): void {
  trigger('selection')
}

export function triggerSuccess(): void {
  trigger('success')
}

export function triggerError(): void {
  trigger('error')
}

export function triggerEdgeBump(): void {
  trigger('edgeBump')
}

export function serveHarmonyHaptic(kind: BridgeHapticsKind): void {
  trigger(kind)
}

// Fire-and-forget like the native modules: a missing bridge must never fail a tap.
function trigger(kind: BridgeHapticsKind): void {
  try {
    window.OrcaHarmonyNative?.triggerHaptic(KINDS[kind])
  } catch {}
}
