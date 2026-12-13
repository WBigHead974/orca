import { BrowserError } from '../../../browser/browser-error'
import { getRuntimeDesktopSurface } from '../../construction/runtime-desktop-surface'
import type { RuntimeBrowserCommandHost } from '../commands/browser-command-contracts'

const HOST_SCREEN_LOCKED_MESSAGE =
  "The host's screen is locked, so this page can't draw. Reconnect once the host is unlocked."

export type ScreencastWindowHostHold = {
  release: () => void
  /** Why no first frame came, when the host's screen explains it. */
  noFrameMessage: () => string | undefined
}

/** A window host's pages are webviews that draw only while its window is drawn and its screen is on and unlocked. */
export function holdScreencastWindowHost(
  guest: { getType(): string },
  host: Pick<RuntimeBrowserCommandHost, 'getAvailableAuthoritativeWindowId'>,
  onScreenLocked: (message: string) => void
): ScreencastWindowHostHold {
  // Offscreen pages, including those a serve host keeps after a desktop attaches, keep their own frame clock.
  const windowId = guest.getType() === 'webview' ? host.getAvailableAuthoritativeWindowId() : null
  if (windowId === null) {
    return { release: () => {}, noFrameMessage: () => undefined }
  }
  const desktop = getRuntimeDesktopSurface()
  if (desktop.isScreenLocked?.()) {
    throw new BrowserError('browser_error', HOST_SCREEN_LOCKED_MESSAGE)
  }
  // Hidden host compositors stop producing guest frames when throttled.
  const releasePublication = desktop.holdRendererPublication?.(windowId)
  const releaseDisplay = desktop.holdDisplayAwake?.()
  const stopLockWatch = desktop.onScreenLocked?.(() => onScreenLocked(HOST_SCREEN_LOCKED_MESSAGE))
  return {
    release: () => {
      releasePublication?.()
      releaseDisplay?.()
      stopLockWatch?.()
    },
    noFrameMessage: () => (desktop.isScreenLocked?.() ? HOST_SCREEN_LOCKED_MESSAGE : undefined)
  }
}
