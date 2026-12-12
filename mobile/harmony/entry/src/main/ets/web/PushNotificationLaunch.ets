import { Want } from '@kit.AbilityKit'

let pending: string | undefined
let listener: (() => void) | undefined

export function receivePushNotificationWant(want: Want): void {
  const data = want.parameters?.['orcaPush']
  if (typeof data === 'string' && data.length > 0 && data.length <= 4096) {
    pending = data
    listener?.()
  }
}

export function takePushNotificationLaunch(): string | undefined {
  const data = pending
  pending = undefined
  return data
}

export function listenForPushNotificationLaunch(next: () => void): () => void {
  listener = next
  return () => {
    if (listener === next) {
      listener = undefined
    }
  }
}
