import { harmonyNative, type HarmonyNativeOperation } from './native-bridge'

const pending = new Map<
  number,
  {
    operation: HarmonyNativeOperation
    complete: (ok: boolean, value?: string) => void
  }
>()
let nextRequestId = 0

window.orcaHarmonyNativeResult = ({ id, operation, ok, value }) => {
  const request = pending.get(id)
  if (request?.operation === operation) {
    request.complete(ok, value)
  }
}

type RequestArgs =
  | [
      operation:
        | 'scanPairing'
        | 'readLegacyPairingCredential'
        | 'deleteLegacyPairingCredential'
        | 'readText'
        | 'loadDeviceStoreKey'
        | 'hasAttentionWidgets'
        | 'takeAttentionLaunch'
        | 'getPushToken'
        | 'takePushNotificationLaunch'
    ]
  | [
      operation:
        | 'copyText'
        | 'openLink'
        | 'loadHostToken'
        | 'deleteHostToken'
        | 'saveDeviceStoreKey'
        | 'loadRelaySecret'
        | 'deleteRelaySecret'
        | 'syncAttentionWidget',
      value: string
    ]
  | [operation: 'saveHostToken' | 'saveRelaySecret', key: string, secret: string]
  | [operation: 'resolveRelayDirector', endpoint: string, body: string, timeoutMs: number]
  | [operation: 'pickPhotos', limit: number]
  | [operation: 'notificationPermission', request: boolean]
  | [operation: 'readPhoto', handle: string, offset: number, length: number]
  | [operation: 'openPhoto' | 'releasePhoto', handle: string]
  | [operation: 'dictationAudio', action: 'start' | 'read' | 'stop', value: number]
  | [
      operation: 'dictationSpeech',
      action: 'status' | 'start' | 'read' | 'finish' | 'cancel',
      locale: string
    ]

function nativeRequestTimeout(args: RequestArgs): number {
  if (args[0] === 'scanPairing' || args[0] === 'pickPhotos') {
    return 300_000
  }
  if (args[0] === 'resolveRelayDirector') {
    return args[3] + 1_000
  }
  if (args[0] === 'dictationAudio' && args[1] === 'start') {
    return 29_000
  }
  if (args[0] === 'notificationPermission' && args[1]) {
    return 120_000
  }
  return 10_000
}

export function requestHarmonyNative(...args: RequestArgs): Promise<string | null> {
  const [operation, value, payload, timeoutMs] = args
  return new Promise((resolve, reject) => {
    const id = ++nextRequestId
    const complete = (ok: boolean, storedValue?: string) => {
      pending.delete(id)
      clearTimeout(timer)
      if (ok) {
        resolve(storedValue ?? null)
      } else {
        reject(new Error(`HarmonyOS native operation failed: ${operation}`))
      }
    }
    const timer = setTimeout(() => complete(false), nativeRequestTimeout(args))
    pending.set(id, { operation, complete })
    try {
      const native = harmonyNative()
      switch (operation) {
        case 'copyText':
          native.copyText(id, value)
          break
        case 'openLink':
          native.openLink(id, value)
          break
        case 'scanPairing':
          native.scanPairing(id)
          break
        case 'loadHostToken':
          native.loadHostToken(id, value)
          break
        case 'saveHostToken':
          native.saveHostToken(id, value, payload)
          break
        case 'deleteHostToken':
          native.deleteHostToken(id, value)
          break
        case 'readLegacyPairingCredential':
          native.readLegacyPairingCredential(id)
          break
        case 'deleteLegacyPairingCredential':
          native.deleteLegacyPairingCredential(id)
          break
        case 'readText':
          native.readText(id)
          break
        case 'loadDeviceStoreKey':
          native.loadDeviceStoreKey(id)
          break
        case 'saveDeviceStoreKey':
          native.saveDeviceStoreKey(id, value)
          break
        case 'loadRelaySecret':
          native.loadRelaySecret(id, value)
          break
        case 'saveRelaySecret':
          native.saveRelaySecret(id, value, payload)
          break
        case 'deleteRelaySecret':
          native.deleteRelaySecret(id, value)
          break
        case 'hasAttentionWidgets':
          native.hasAttentionWidgets(id)
          break
        case 'syncAttentionWidget':
          native.syncAttentionWidget(id, value)
          break
        case 'takeAttentionLaunch':
          native.takeAttentionLaunch(id)
          break
        case 'resolveRelayDirector':
          native.resolveRelayDirector(id, value, payload, timeoutMs)
          break
        case 'pickPhotos':
          native.pickPhotos(id, value)
          break
        case 'openPhoto':
          native.openPhoto(id, value)
          break
        case 'readPhoto':
          native.readPhoto(id, value, payload, timeoutMs)
          break
        case 'releasePhoto':
          native.releasePhoto(id, value)
          break
        case 'dictationAudio':
          native.dictationAudio(id, value, payload)
          break
        case 'dictationSpeech':
          native.dictationSpeech(id, value, payload)
          break
        case 'notificationPermission':
          native.notificationPermission(id, value)
          break
        case 'getPushToken':
          native.getPushToken(id)
          break
        case 'takePushNotificationLaunch':
          native.takePushNotificationLaunch(id)
          break
      }
    } catch {
      complete(false)
    }
  })
}
