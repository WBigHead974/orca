import { waitForPromiseWithSignal } from '../../../src/shared/concurrency/abort-signal-reason'
import { requestHarmonyNative } from '../native-request'

export const hasNativePairingKeychain = true

export async function readPairingKeychainItem(
  key: string,
  signal?: AbortSignal
): Promise<string | null> {
  if (signal?.aborted) {
    return null
  }
  try {
    return await waitForPromiseWithSignal(requestHarmonyNative('loadRelaySecret', key), signal)
  } catch (error) {
    if (signal?.aborted) {
      return null
    }
    throw error
  }
}

export async function writePairingKeychainItem(key: string, value: string): Promise<void> {
  await requestHarmonyNative('saveRelaySecret', key, value)
}

export async function deletePairingKeychainItem(key: string): Promise<void> {
  await requestHarmonyNative('deleteRelaySecret', key)
}
