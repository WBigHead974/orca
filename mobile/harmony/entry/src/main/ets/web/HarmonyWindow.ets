import { common } from '@kit.AbilityKit'
import { window } from '@kit.ArkUI'

interface HarmonyWindowInsets {
  top: number
  right: number
  bottom: number
  left: number
  keyboardHeight: number
}

type ColorScheme = 'light' | 'dark'

export class HarmonyWindow {
  private mainWindow?: window.Window
  private scheme?: ColorScheme
  private attachment = 0
  private readonly toLogicalPixels: (pixels: number) => number
  private readonly onChange: () => void

  constructor(toLogicalPixels: (pixels: number) => number, onChange: () => void) {
    this.toLogicalPixels = toLogicalPixels
    this.onChange = onChange
  }

  async attach(context: common.UIAbilityContext): Promise<void> {
    const attachment = ++this.attachment
    const mainWindow = await window.getLastWindow(context)
    if (attachment !== this.attachment) {
      return
    }
    this.mainWindow = mainWindow
    mainWindow.on('avoidAreaChange', this.onAvoidAreaChange)
    if (this.scheme !== undefined) {
      this.setSystemBarStyle(this.scheme)
    }
    this.onChange()
  }

  dispose(): void {
    this.attachment += 1
    const mainWindow = this.mainWindow
    this.mainWindow = undefined
    if (mainWindow !== undefined) {
      try {
        mainWindow.off('avoidAreaChange', this.onAvoidAreaChange)
      } catch {}
    }
  }

  readInsets(): HarmonyWindowInsets {
    const mainWindow = this.mainWindow
    if (mainWindow !== undefined) {
      try {
        const system = mainWindow.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM)
        const navigation = mainWindow.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR)
        const cutout = mainWindow.getWindowAvoidArea(window.AvoidAreaType.TYPE_CUTOUT)
        const keyboard = mainWindow.getWindowAvoidArea(window.AvoidAreaType.TYPE_KEYBOARD)
        return {
          top: this.toLogicalPixels(Math.max(system.topRect.height, navigation.topRect.height, cutout.topRect.height)),
          right: this.toLogicalPixels(Math.max(system.rightRect.width, navigation.rightRect.width, cutout.rightRect.width)),
          bottom: this.toLogicalPixels(Math.max(system.bottomRect.height, navigation.bottomRect.height, cutout.bottomRect.height)),
          left: this.toLogicalPixels(Math.max(system.leftRect.width, navigation.leftRect.width, cutout.leftRect.width)),
          keyboardHeight: this.toLogicalPixels(keyboard.bottomRect.height)
        }
      } catch {}
    }
    return { top: 0, right: 0, bottom: 0, left: 0, keyboardHeight: 0 }
  }

  setSystemBarStyle(scheme: ColorScheme): void {
    this.scheme = scheme
    const color = scheme === 'dark' ? '#F0F0F0' : '#0A0A0A'
    try {
      this.mainWindow?.setWindowSystemBarProperties({
        statusBarColor: '#00000000',
        navigationBarColor: '#00000000',
        statusBarContentColor: color,
        navigationBarContentColor: color
      }).catch(() => {})
    } catch {}
  }

  async keepScreenAwake(active: boolean): Promise<void> {
    await this.mainWindow?.setWindowKeepScreenOn(active)
  }

  private readonly onAvoidAreaChange = (event: window.AvoidAreaOptions): void => {
    if (event.type === window.AvoidAreaType.TYPE_SYSTEM ||
      event.type === window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR ||
      event.type === window.AvoidAreaType.TYPE_CUTOUT || event.type === window.AvoidAreaType.TYPE_KEYBOARD) {
      this.onChange()
    }
  }
}
