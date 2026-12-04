import { url, util } from '@kit.ArkTS'
import { rcp } from '@kit.RemoteCommunicationKit'

const MAX_DIRECTOR_URL_LENGTH = 2048
const MAX_DIRECTOR_REQUEST_BYTES = 1024
const MAX_DIRECTOR_RESPONSE_BYTES = 16 * 1024
const MAX_DIRECTOR_TIMEOUT_MS = 10_000

interface RelayDirectorReply {
  status: number
  body: string
  retryAfter?: string
}

export async function requestRelayDirector(endpoint: string, body: string, timeoutMs: number): Promise<string> {
  if (typeof endpoint !== 'string' || endpoint.length > MAX_DIRECTOR_URL_LENGTH ||
    !/^https:\/\/[^/?#@\\]+\/v1\/resolve$/.test(endpoint) || /[\x00-\x20\x7f]/.test(endpoint)) {
    throw new Error('Invalid relay director endpoint')
  }
  const parsed = url.URL.parseURL(endpoint)
  if (!parsed.hostname || parsed.username || parsed.password || parsed.toString() !== endpoint) {
    throw new Error('Invalid relay director endpoint')
  }
  if (typeof body !== 'string' || body.length > MAX_DIRECTOR_REQUEST_BYTES ||
    new util.TextEncoder().encodeInto(body).byteLength > MAX_DIRECTOR_REQUEST_BYTES ||
    !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MAX_DIRECTOR_TIMEOUT_MS) {
    throw new Error('Invalid relay director request')
  }

  const request = new rcp.Request(endpoint, 'POST')
  request.headers = { 'content-type': 'application/json' }
  request.content = body
  const session = rcp.createSession({
    requestConfiguration: {
      security: { remoteValidation: 'system' },
      transfer: { autoRedirect: false, timeout: { connectMs: timeoutMs, transferMs: timeoutMs } }
    }
  })
  const data = new Uint8Array(MAX_DIRECTOR_RESPONSE_BYTES)
  let bytesReceived = 0
  let timer: number | undefined
  let finished = false

  try {
    const bounds = new Promise<rcp.Response>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Relay director request timed out')), timeoutMs)
      request.destination = (chunk: ArrayBuffer): void => {
        if (finished) {
          return
        }
        if (bytesReceived + chunk.byteLength > data.byteLength) {
          finished = true
          reject(new Error('Relay director response too large'))
          return
        }
        data.set(new Uint8Array(chunk), bytesReceived)
        bytesReceived += chunk.byteLength
      }
    })
    const response = await Promise.race([bounds, session.fetch(request)])
    const source = bytesReceived === 0 && response.body !== undefined
      ? new Uint8Array(response.body) : data.subarray(0, bytesReceived)
    if (source.byteLength > MAX_DIRECTOR_RESPONSE_BYTES) {
      throw new Error('Relay director response too large')
    }
    const reply: RelayDirectorReply = {
      status: response.statusCode,
      body: new util.TextDecoder('utf-8').decodeToString(source)
    }
    for (const key of Object.keys(response.headers)) {
      if (key.toLowerCase() === 'retry-after') {
        const value = response.headers[key]
        const header = typeof value === 'string' ? value : value?.[0]
        if (header !== undefined && header.length <= 128) {
          reply.retryAfter = header
        }
        break
      }
    }
    return JSON.stringify(reply)
  } finally {
    finished = true
    if (timer !== undefined) {
      clearTimeout(timer)
    }
    try {
      session.close()
    } catch {}
  }
}
