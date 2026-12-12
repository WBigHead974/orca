import type { MobilePushToken } from '../../src/notifications/push-registration/push-token'
import { requestHarmonyNative } from '../native-request'

// API 12 has no tokenUpdate event. The shared foreground lease reads the token again.
export const cacheDevicePushToken = false

export async function getDevicePushToken(): Promise<MobilePushToken | null> {
  const token = await requestHarmonyNative('getPushToken').catch(() => null)
  return token ? { platform: 'harmonyos', token } : null
}

export function addPushTokenListener(_listener: (token: MobilePushToken) => void): () => void {
  return () => {}
}
