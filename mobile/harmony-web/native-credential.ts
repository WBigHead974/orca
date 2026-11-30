import { harmonyNative, type HarmonyCredentialOperation } from './native-bridge'

const pending = new Map<
  number,
  {
    operation: HarmonyCredentialOperation
    complete: (ok: boolean, value?: string) => void
  }
>()
let nextRequestId = 0

window.orcaHarmonyCredential = ({ id, operation, ok, value }) => {
  const request = pending.get(id)
  if (request?.operation === operation) {
    request.complete(ok, value)
  }
}

export function nativeCredential(
  operation: HarmonyCredentialOperation,
  value = ''
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const id = ++nextRequestId
    const complete = (ok: boolean, storedValue?: string) => {
      pending.delete(id)
      clearTimeout(timer)
      if (ok) {
        resolve(storedValue ?? null)
      } else {
        reject(new Error('Secure credential storage is unavailable'))
      }
    }
    const timer = setTimeout(() => complete(false), 10_000)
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
      }
    } catch {
      complete(false)
    }
  })
}
