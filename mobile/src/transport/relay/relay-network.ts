import { receiveBinaryAsBase64 } from '../encryption/websocket-payload-bytes'

export function openRelaySocket(url: string): WebSocket {
  return receiveBinaryAsBase64(new WebSocket(url))
}

export function fetchRelayDirector(
  url: string,
  init: RequestInit,
  _timeoutMs: number
): Promise<Response> {
  return fetch(url, init)
}
