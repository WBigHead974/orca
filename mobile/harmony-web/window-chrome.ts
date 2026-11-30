import { BridgeKeyboardInsetSchema } from '../src/mobile-web-shell/bridge/page-geometry/bridge-keyboard-inset'
import { BridgeSafeAreaInsetsSchema } from '../src/mobile-web-shell/bridge/page-geometry/bridge-safe-area-insets'

const WindowInsetsSchema = BridgeSafeAreaInsetsSchema.extend({
  keyboardHeight: BridgeKeyboardInsetSchema
})

export function syncHarmonyWindow(): void {
  window.orcaHarmonyInsets = applyWindowInsets
  try {
    const insets = window.OrcaHarmonyNative?.getWindowInsets?.()
    if (insets) {
      applyWindowInsets(JSON.parse(insets))
    }
  } catch {}

  const theme = matchMedia('(prefers-color-scheme: dark)')
  function syncSystemBarStyle(): void {
    window.OrcaHarmonyNative?.setSystemBarStyle?.(theme.matches ? 'dark' : 'light')
  }
  theme.addEventListener('change', syncSystemBarStyle)
  syncSystemBarStyle()
}

function applyWindowInsets(insets: unknown): void {
  const result = WindowInsetsSchema.safeParse(insets)
  if (!result.success) {
    return
  }
  const { top, right, bottom, left } = result.data
  const style = document.documentElement.style
  style.setProperty('--harmony-inset-top', `${top}px`)
  style.setProperty('--harmony-inset-right', `${right}px`)
  style.setProperty('--harmony-inset-bottom', `${bottom}px`)
  style.setProperty('--harmony-inset-left', `${left}px`)
}
