import {
  publishShellKeyboardSource,
  useKeyboardOcclusion
} from '../../src/platform/keyboard/keyboard-occlusion.web'
import { harmonyKeyboardInsetSource } from './harmony-safe-area-provider'

export {
  currentSoftKeyboardHeight,
  subscribeSoftKeyboard,
  useKeyboardOcclusion
} from '../../src/platform/keyboard/keyboard-occlusion.web'

export function startHarmonyKeyboard(): void {
  if (window.OrcaHarmonyNative?.getWindowInsets) {
    publishShellKeyboardSource(harmonyKeyboardInsetSource)
  }
}

export function useSoftKeyboard(): { height: number; visible: boolean } {
  const height = useKeyboardOcclusion()
  return { height, visible: height > 0 }
}
