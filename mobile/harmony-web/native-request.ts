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
        | 'load'
        | 'clear'
        | 'scanPairing'
        | 'readLegacyPairingCredential'
        | 'deleteLegacyPairingCredential'
        | 'readText'
        | 'loadDeviceStoreKey'
    ]
  | [
      operation:
        | 'save'
        | 'copyText'
        | 'openLink'
        | 'loadHostToken'
        | 'deleteHostToken'
        | 'saveDeviceStoreKey',
      value: string
    ]
  | [operation: 'saveHostToken', hostId: string, token: string]

export function requestHarmonyNative(...args: RequestArgs): Promise<string | null> {
  const [operation, value, token] = args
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
    const timer = setTimeout(() => complete(false), operation === 'scanPairing' ? 300_000 : 10_000)
    pending.set(id, { operation, complete })
    try {
      const native = harmonyNative()
      switch (operation) {
        case 'load':
          native.loadCredential(id)
          break
        case 'save':
          native.saveCredential(id, value)
          break
        case 'clear':
          native.clearCredential(id)
          break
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
          native.saveHostToken(id, value, token)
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
      }
    } catch {
      complete(false)
    }
  })
}
