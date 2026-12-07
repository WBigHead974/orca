import { receiveBinaryAsBase64 } from '../encryption/websocket-payload-bytes'

export function openRelaySocket(url: string, headers?: Record<string, string>): WebSocket {
  return receiveBinaryAsBase64(createNativeRelayWebSocket(url, headers))
}

function createNativeRelayWebSocket(url: string, headers?: Record<string, string>): WebSocket {
  if (!headers || typeof navigator === 'undefined' || navigator.product !== 'ReactNative') {
    return new WebSocket(url)
  }
  // React Native's WebSocket constructor accepts a 3rd `{ headers }` option on iOS/Android.
  const socket: unknown = Reflect.construct(WebSocket, [url, undefined, { headers }])
  return socket instanceof WebSocket ? socket : new WebSocket(url)
}

export function fetchRelayDirector(
  url: string,
  init: RequestInit,
  _timeoutMs: number
): Promise<Response> {
  return fetch(url, init)
}
