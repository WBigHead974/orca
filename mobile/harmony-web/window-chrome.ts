import { startHarmonyKeyboard } from './adapters/harmony-keyboard-source'
import { startHarmonyInsets } from './adapters/harmony-safe-area-provider'

export function syncHarmonyWindow(): void {
  startHarmonyInsets()
  startHarmonyKeyboard()

  const theme = matchMedia('(prefers-color-scheme: dark)')
  function syncSystemBarStyle(): void {
    try {
      window.OrcaHarmonyNative?.setSystemBarStyle?.(theme.matches ? 'dark' : 'light')
    } catch {}
  }
  theme.addEventListener('change', syncSystemBarStyle)
  syncSystemBarStyle()
}
