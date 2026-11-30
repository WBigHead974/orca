import { requestHarmonyNative } from '../native-request'

export function readHostDeviceToken(hostId: string): Promise<string | null> {
  return requestHarmonyNative('loadHostToken', hostId)
}

export async function writeHostDeviceToken(hostId: string, token: string): Promise<void> {
  await requestHarmonyNative('saveHostToken', hostId, token)
}

export async function deleteHostDeviceToken(hostId: string): Promise<void> {
  await requestHarmonyNative('deleteHostToken', hostId)
}
