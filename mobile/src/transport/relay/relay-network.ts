import { receiveBinaryAsBase64 } from '../encryption/websocket-payload-bytes'

// Retain a healthy Relay briefly across routine app switches without waking the app.
export const RELAY_BACKGROUND_GRACE_MS: number | null = 30_000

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
