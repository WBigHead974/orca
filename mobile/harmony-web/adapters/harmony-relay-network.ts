import * as z from 'zod'
import {
  throwIfSignalAborted,
  waitForPromiseWithSignal
} from '../../../src/shared/concurrency/abort-signal-reason'
import { requestHarmonyNative } from '../native-request'

// The native WebSocket can stay connected while ArkWeb is suspended.
export const RELAY_BACKGROUND_GRACE_MS: number | null = null

export { createHarmonySocket as openRelaySocket } from '../native-websocket'

const directorResponse = z.object({
  status: z.number().int().min(200).max(599),
  body: z.string(),
  retryAfter: z.string().optional()
})

export async function fetchRelayDirector(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const signal = init.signal ?? undefined
  throwIfSignalAborted(signal)
  if (init.method !== 'POST' || typeof init.body !== 'string') {
    throw new Error('Invalid Relay director request')
  }
  const raw = await waitForPromiseWithSignal(
    requestHarmonyNative('resolveRelayDirector', url, init.body, timeoutMs),
    signal
  )
  const { status, body, retryAfter } = directorResponse.parse(JSON.parse(raw ?? 'null'))
  return new Response([204, 205, 304].includes(status) ? null : body, {
    status,
    headers: retryAfter === undefined ? undefined : { 'retry-after': retryAfter }
  })
}
