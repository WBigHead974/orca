import { constants, generateKeyPairSync, verify } from 'node:crypto'
import assert from 'node:assert/strict'
import { expect, it } from 'vitest'
import { z } from 'zod'
import { loadPushConfig } from '../config.js'
import { createPushHostKeypair } from '../host-auth/host-challenge-answering.test-fixture.js'
import { createPushServerHarness, notification } from './push-server-harness.test-fixture.js'

const token = 'synthetic-harmony-registration'
const registration = { v: 1, platform: 'harmonyos', deviceId: 'synthetic-phone', token }
const RequestBody = z.object({
  target: z.object({ token: z.array(z.string()) }),
  pushOptions: z.object({ testMessage: z.boolean() }),
  payload: z.object({ notification: z.object({ clickAction: z.object({ actionType: z.number(), data: z.object({ orcaPush: z.string() }) }) }) })
})

it.each([
  { testMessage: undefined, sound: false, flags: { isSoundEnabled: false }, test: undefined },
  { testMessage: 'true', sound: true, flags: undefined, test: true },
  { testMessage: undefined, sound: undefined, flags: undefined, test: undefined }
])('preserves HMS test and sound options for %o', async ({ testMessage, sound, flags, test }) => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const config = loadPushConfig({
    ORCA_PUSH_PUBLIC_URL: 'https://push.onorca.dev',
    ORCA_PUSH_FCM_PROJECT_ID: 'fixture-project',
    ORCA_PUSH_HMS_PROJECT_ID: '123',
    ORCA_PUSH_HMS_SERVICE_ACCOUNT: JSON.stringify({
      key_id: 'fixture-key',
      sub_account: 'fixture-account',
      private_key: privateKey.export({ format: 'pem', type: 'pkcs8' })
    }),
    ORCA_PUSH_HMS_TEST_MESSAGE: testMessage
  })
  const requests: Request[] = []
  const harness = await createPushServerHarness({ hms: config.hms }, {
    hmsFetch: async (url, init) => {
      requests.push(new Request(url, init))
      return Response.json({ code: '80000000' })
    }
  })
  try {
    const host = await harness.signIn(createPushHostKeypair(23))
    const registered = await harness.post('/v1/devices', registration, host)
    const { registrationId } = z.object({ registrationId: z.string() }).parse(await registered.json())
    await harness.post('/v1/send', {
      v: 1,
      registrationIds: [registrationId],
      notification: notification({ sound })
    }, host)
    await harness.flushDeliveries()
    expect(requests).toHaveLength(1)
    const body = z.object({
      pushOptions: z.object({ testMessage: z.boolean().optional() }),
      payload: z.object({ notification: z.object({ notificationFlags: z.unknown().optional() }) })
    }).parse(await requests[0]?.json())
    expect(body.pushOptions.testMessage).toBe(test)
    expect(body.payload.notification.notificationFlags).toEqual(flags)
  } finally {
    await harness.close()
  }
})

it('refuses HarmonyOS registrations without an HMS provider and retains the Android route', async () => {
  const harness = await createPushServerHarness()
  try {
    const host = await harness.signIn(createPushHostKeypair(21))
    expect(await (await harness.authorized('/v1/devices/capabilities', {}, host)).json()).toEqual({ harmonyos: false })
    expect((await harness.post('/v1/devices', registration, host)).status).toBe(409)
    expect(await (await harness.authorized('/v1/devices', {}, host)).json()).toEqual({ devices: [] })
    expect(await harness.registerAndroid(host)).toBeTruthy()
  } finally {
    await harness.close()
  }
})

it('sends an ordinary HarmonyOS alert with a signed request and retains a token rejected for project rights', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const received: Request[] = []
  const harness = await createPushServerHarness(
    { hms: { projectId: '123', credentials: { keyId: 'fixture-kid', issuer: 'fixture-account', privateKey }, category: 'MARKETING', testMessage: true } },
    { hmsFetch: async (url, init) => {
      received.push(new Request(url, init))
      return Response.json({ code: '80300007', msg: JSON.stringify({ illegalTokens: { noRight: [token] } }) })
    } }
  )
  try {
    const host = await harness.signIn(createPushHostKeypair(22))
    expect(await (await harness.authorized('/v1/devices/capabilities', {}, host)).json()).toEqual({ harmonyos: true })
    const first = await harness.post('/v1/devices', registration, host)
    expect(first.status).toBe(200)
    const { registrationId } = z.object({ registrationId: z.string() }).parse(await first.json())
    const renewal = await harness.post('/v1/devices', registration, host)
    expect(await renewal.json()).toEqual({ registrationId })
    const send = await harness.post('/v1/send', { v: 1, registrationIds: [registrationId], notification: notification() }, host)
    expect(await send.json()).toEqual({ results: [{ registrationId, status: 'queued' }] })
    await harness.flushDeliveries()
    expect(received).toHaveLength(1)
    const request = received[0]
    assert.ok(request)
    expect(request.url).toBe('https://push-api.cloud.huawei.com/v3/123/messages:send')
    expect(request.headers.get('push-type')).toBe('0')
    const [header, claims, signature] = (request.headers.get('authorization') ?? '').slice(7).split('.')
    assert.ok(header && claims && signature)
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({ alg: 'PS256', kid: 'fixture-kid' })
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toEqual({ aud: 'https://oauth-login.cloud.huawei.com/oauth2/v3/token', iss: 'fixture-account', iat: 1700000000, exp: 1700003600 })
    expect(verify('sha256', Buffer.from(`${header}.${claims}`), { key: publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }, Buffer.from(signature, 'base64url'))).toBe(true)
    const body = RequestBody.parse(await request.json())
    expect(body.target).toEqual({ token: [token] })
    expect(body.pushOptions.testMessage).toBe(true)
    expect(body.payload.notification.clickAction.actionType).toBe(0)
    expect(JSON.parse(body.payload.notification.clickAction.data.orcaPush)).toMatchObject({ kind: 'alert', worktreeId: 'wt-1', notificationId: 'note-1' })
    expect((await harness.server.devices.findById(registrationId))?.dead).toBe(false)
    expect((await harness.authorized(`/v1/devices/${registrationId}`, { method: 'DELETE' }, host)).status).toBe(204)
  } finally {
    await harness.close()
  }
})
