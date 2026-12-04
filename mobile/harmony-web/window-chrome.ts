import { getMobileUiLocale, subscribeMobileUiLanguage } from '../src/i18n/mobile-i18n'
import { followDeviceUiLocale } from '../src/i18n/ui-language-preference'
import { getMobileColorScheme, subscribeMobileColorScheme } from '../src/theme/mobile-theme'
import { startHarmonyKeyboard } from './adapters/harmony-keyboard-source'
import { startHarmonyInsets } from './adapters/harmony-safe-area-provider'

export function syncHarmonyWindow(): void {
  startHarmonyInsets()
  startHarmonyKeyboard()

  function syncTheme(): void {
    const scheme = getMobileColorScheme()
    document.documentElement.dataset.theme = scheme
    try {
      window.OrcaHarmonyNative?.setSystemBarStyle?.(scheme)
    } catch {}
  }
  const syncLanguage = () => {
    document.documentElement.lang = getMobileUiLocale()
  }
  subscribeMobileColorScheme(syncTheme)
  subscribeMobileUiLanguage(syncLanguage)
  window.addEventListener('languagechange', () => {
    void followDeviceUiLocale([...navigator.languages])
  })
  syncTheme()
  syncLanguage()
}
