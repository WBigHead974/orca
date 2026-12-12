import { z } from 'zod'
import { orcaDataStrings, type PushDelivery } from '../../delivery/push-delivery-message.js'
import { providerRetryAfter } from '../provider-retry-delay.js'
import type { PushProviderOutcome } from '../push-provider-outcome.js'

const HmsResponse = z.object({
  code: z.string().regex(/^\d{8}$/),
  msg: z.string().optional()
})
const RejectedTokens = z.object({
  illegalTokens: z.object({ tokenFormatError: z.array(z.string()).optional() }).optional()
})

function reportsInvalidToken(message: string, token: string): boolean {
  try {
    const rejected = RejectedTokens.safeParse(JSON.parse(message))
    return rejected.success && rejected.data.illegalTokens?.tokenFormatError?.includes(token) === true
  } catch {
    return false
  }
}

export type HmsClientOptions = {
  projectId: string
  category: string
  testMessage: boolean
  authorize: () => string
  fetch?: typeof globalThis.fetch
  now?: () => number
}

export class HmsClient {
  constructor(private readonly options: HmsClientOptions) {}

  async send(delivery: PushDelivery, device: { token: string }): Promise<PushProviderOutcome> {
    const remainingSeconds = Math.ceil((delivery.expiresAt - (this.options.now ?? Date.now)()) / 1000)
    if (remainingSeconds <= 0) {
      return { status: 'error', reason: 'expired' }
    }
    if (delivery.orca.kind === 'dismiss') {
      return { status: 'error', reason: 'hms_dismiss_unsupported' }
    }
    const body = {
      payload: {
        notification: {
          category: this.options.category,
          title: delivery.title,
          body: delivery.body,
          ...(delivery.sound === false ? { notificationFlags: { isSoundEnabled: false } } : {}),
          clickAction: { actionType: 0, data: { orcaPush: JSON.stringify(orcaDataStrings({ ...delivery.orca, kind: 'alert' })) } },
          foregroundShow: true,
          notifyId: Number.parseInt(delivery.collapseId.slice(0, 7), 16)
        }
      },
      target: { token: [device.token] },
      pushOptions: { ttl: Math.min(86_400, remainingSeconds), ...(this.options.testMessage ? { testMessage: true } : {}) }
    }
    if (Buffer.byteLength(JSON.stringify({ ...body, target: { token: [] } })) > 4096) {
      return { status: 'error', reason: 'hms_payload_too_large' }
    }
    try {
      const request = this.options.fetch ?? globalThis.fetch
      const response = await request(`https://push-api.cloud.huawei.com/v3/${this.options.projectId}/messages:send`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        headers: {
          authorization: `Bearer ${this.options.authorize()}`,
          'content-type': 'application/json',
          'push-type': '0'
        },
        body: JSON.stringify(body)
      })
      const data = HmsResponse.safeParse(await response.json().catch(() => null))
      if (response.ok && data.success && data.data.code === '80000000') {
        return { status: 'sent' }
      }
      const code = data.success ? data.data.code : undefined
      if (data.success && (code === '80100000' || code === '80300007') && data.data.msg) {
        if (reportsInvalidToken(data.data.msg, device.token)) {
          return { status: 'dead', reason: 'hms_invalid_token' }
        }
      }
      return {
        status: 'error',
        reason: code ? `hms_${code}` : `hms_http_${response.status}`,
        retryable: response.status === 429 || response.status >= 500 || code === '81000001' || code === '80300029',
        retryAfterMs: providerRetryAfter(response.headers.get('retry-after') ?? undefined)
      }
    } catch {
      return { status: 'error', reason: 'hms_transport_failed', retryable: true }
    }
  }
}
