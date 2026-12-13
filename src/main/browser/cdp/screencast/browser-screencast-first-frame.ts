import type { WebContents } from 'electron'
import { ORCA_BROWSER_BLANK_URL } from '../../../../shared/browser/browser-blank-page'
import type { BrowserScreencastLaneController } from './browser-screencast-lane'
import type { BrowserScreencastOptions } from './browser-screencast-stream-types'

const NO_FRAME_TIMEOUT_MS = 10_000
const FIRST_FRAME_RECOVERY_DELAY_MS = 3_500

export function createScreencastFirstFrameWatch(
  webContents: WebContents,
  options: Pick<BrowserScreencastOptions, 'onError' | 'noFrameMessage'>,
  lanes: ReadonlySet<BrowserScreencastLaneController>
): {
  start: () => void
  onNavigation: () => void
  watchFrames: (onFrame: BrowserScreencastOptions['onFrame']) => BrowserScreencastOptions['onFrame']
  dispose: () => void
} {
  let watching = false
  let firstFrameSeen = false
  let recoveryAttempted = false
  let recoveryTimer: ReturnType<typeof setTimeout> | undefined
  let noFrameTimer: ReturnType<typeof setTimeout> | undefined
  const clearTimers = (): void => {
    clearTimeout(recoveryTimer)
    clearTimeout(noFrameTimer)
    recoveryTimer = undefined
    noFrameTimer = undefined
  }
  const hasNavigated = (): boolean => {
    if (webContents.isDestroyed()) {
      return false
    }
    const url = webContents.getURL?.()
    return url !== '' && url !== 'about:blank' && url !== ORCA_BROWSER_BLANK_URL
  }
  const canRestart = (): boolean => watching && !options.noFrameMessage?.()
  const onNavigation = (): void => {
    if (!watching || firstFrameSeen) {
      return
    }
    // Blank tabs can wait indefinitely for an address before the first real page commits.
    if (!hasNavigated()) {
      clearTimers()
      return
    }
    if (noFrameTimer) {
      return
    }
    noFrameTimer = setTimeout(() => {
      noFrameTimer = undefined
      if (watching && !firstFrameSeen && hasNavigated()) {
        options.onError?.(options.noFrameMessage?.() ?? 'Browser stream timed out.')
      }
    }, NO_FRAME_TIMEOUT_MS)
    if (!recoveryAttempted) {
      recoveryTimer = setTimeout(() => {
        recoveryTimer = undefined
        const shouldRecover = (): boolean =>
          noFrameTimer !== undefined && !firstFrameSeen && hasNavigated() && canRestart()
        if (shouldRecover()) {
          recoveryAttempted = true
          for (const lane of lanes) {
            lane.recoverFirstFrame(shouldRecover, canRestart)
          }
        }
      }, FIRST_FRAME_RECOVERY_DELAY_MS)
    }
  }
  return {
    start: () => {
      watching = true
      onNavigation()
    },
    onNavigation,
    watchFrames: (onFrame) => (bytes) => {
      if (!firstFrameSeen) {
        firstFrameSeen = true
        clearTimers()
      }
      return onFrame(bytes)
    },
    dispose: () => {
      watching = false
      clearTimers()
    }
  }
}
