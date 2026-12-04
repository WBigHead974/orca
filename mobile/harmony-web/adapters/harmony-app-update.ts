import {
  createAppUpdateChecker,
  type AppUpdateState
} from '../../src/app-update/app-update-checker'
import { EMPTY_APP_UPDATE_PREFERENCES } from '../../src/storage/app-update-preferences'

export const installedAppVersion = null
export const isRetiredGithubAndroidApp = false
export const isGooglePlayInstall = false
export const canCheckForAppUpdates = false

export const appUpdateChecker = createAppUpdateChecker({
  source: null,
  installedVersion: null,
  now: Date.now,
  setTimer: setTimeout,
  clearTimer: clearTimeout,
  subscribeForeground: () => () => {},
  loadPreferences: async () => EMPTY_APP_UPDATE_PREFERENCES,
  saveCheck: async () => {},
  saveDismissedVersion: async () => {}
})

export function useAppUpdateState(): AppUpdateState {
  return appUpdateChecker.getSnapshot()
}

export function openAppUpdate(_url: string): void {}
