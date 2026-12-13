import { describe, expect, it, vi } from 'vitest'
import { deriveRelayHostId } from '../mobile-cloud-relay/director/relay-http-client'
import { buildPushChallengeFixture, createPushHostKeypair } from './push-host-challenge-fixtures'
import { PushGatewaySession } from './push-gateway-session'
import { PushGatewayClient } from './push-gateway-client'

const ORIGIN = 'https://push.onorca.dev'

it('keeps a temporary gateway error distinct from unsupported HarmonyOS push', async () => {
  const keypair = createPushHostKeypair()
  const hostFingerprint = deriveRelayHostId(keypair.publicKey)
  const now = 1_770_000_000_000
  const capabilities = [
    new Response(null, { status: 503 }),
    Response.json({ harmonyos: false }),
    new Response(null, { status: 404 }),
    Response.json({ harmonyos: true })
  ]
  const client = new PushGatewayClient({
    gatewayUrl: ORIGIN,
    keypair,
    now: () => now,
    fetch: async (input) => {
      const path = new URL(String(input)).pathname
      if (path === '/v1/host/challenge') {
        return Response.json(
          buildPushChallengeFixture({
            hostKeypair: keypair,
            gatewayOrigin: ORIGIN,
            hostFingerprint,
            issuedAt: now
          }).challenge
        )
      }
      if (path === '/v1/host/session') {
        return Response.json({
          sessionToken: 'session-1',
          expiresAt: now + 3_600_000,
          hostFingerprint
        })
      }
      const response = capabilities.shift()
      if (path !== '/v1/devices/capabilities' || !response) {
        throw new Error('Unexpected capability request')
      }
      return response
    }
  })
  await expect(client.supportsHarmonyPush()).rejects.toThrow(
    'Push gateway capability is unavailable'
  )
  await expect(client.supportsHarmonyPush()).resolves.toBe(false)
  await expect(client.supportsHarmonyPush()).resolves.toBe(false)
  await expect(client.supportsHarmonyPush()).resolves.toBe(true)
})

it('retries sign-in after proxy authentication fails but caches a gateway refusal', async () => {
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 407 }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
  const session = new PushGatewaySession({
    origin: ORIGIN,
    keypair: createPushHostKeypair(),
    fetchImpl,
    now: () => 1_770_000_000_000
  })

  expect(await session.ensure(null)).toEqual({ ok: false, reason: 'unreachable' })
  expect(await session.ensure(null)).toEqual({ ok: false, reason: 'rejected' })
  expect(await session.ensure(null)).toEqual({ ok: false, reason: 'rejected' })
  expect(fetchImpl).toHaveBeenCalledTimes(2)
})

describe('PushGatewaySession clock refusals', () => {
  it('signs in again as soon as an ahead clock is set back, instead of waiting out the cache', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const keypair = createPushHostKeypair()
    const hostFingerprint = deriveRelayHostId(keypair.publicKey)
    const gatewayNow = 1_770_000_000_000
    let hostNow = gatewayNow + 3_600_000
    const paths: string[] = []
    const fetchImpl: typeof fetch = async (input) => {
      const path = new URL(input instanceof Request ? input.url : String(input)).pathname
      paths.push(path)
      const body =
        path === '/v1/host/challenge'
          ? buildPushChallengeFixture({
              hostKeypair: keypair,
              gatewayOrigin: ORIGIN,
              hostFingerprint,
              issuedAt: gatewayNow
            }).challenge
          : { sessionToken: 'session-1', expiresAt: gatewayNow + 3_600_000, hostFingerprint }
      return new Response(JSON.stringify(body), { status: 200 })
    }
    const session = new PushGatewaySession({
      origin: ORIGIN,
      keypair,
      fetchImpl,
      now: () => hostNow
    })

    expect(await session.ensure(null)).toEqual({
      ok: false,
      reason: 'rejected',
      clockSkewMs: 3_600_000
    })
    expect(session.clockSkewMs()).toBe(3_600_000)

    hostNow = gatewayNow + 1_000
    expect((await session.ensure(null)).ok).toBe(true)
    expect(session.clockSkewMs()).toBeNull()
    expect(paths).toEqual(['/v1/host/challenge', '/v1/host/challenge', '/v1/host/session'])
  })
})
