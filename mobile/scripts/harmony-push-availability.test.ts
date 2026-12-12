import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { probeHarmonyPush } from '../harmony-web/adapters/harmony-push-availability-probe'
import type { RpcResponse } from '../src/transport/rpc/rpc-wire-types'

const readPermission = async () => 'granted'

const transient: RpcResponse = {
  id: 'probe',
  ok: false,
  error: { code: 'internal_error', message: 'Unavailable' }
}
const supported: RpcResponse = { id: 'probe', ok: true, result: { harmonyos: true } }

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

it('retries an RPC error and timeout before recording support on the same client', async () => {
  let attempts = 0
  const answers: boolean[] = []
  const stop = probeHarmonyPush(
    {
      sendRequest: async (_method, _params, options) => {
        attempts++
        if (attempts === 1) {
          return transient
        }
        if (attempts === 2) {
          return new Promise((_resolve, reject) => {
            setTimeout(() => reject(new Error('Request timed out')), options?.timeoutMs)
          })
        }
        return supported
      }
    },
    (answer) => answers.push(answer),
    readPermission
  )
  await vi.advanceTimersByTimeAsync(50_000)
  expect(attempts).toBe(2)
  expect(answers).toEqual([])
  await vi.runAllTimersAsync()
  expect(attempts).toBe(3)
  expect(answers).toEqual([true])
  stop()
})

it('leaves repeated failures unresolved and limits the retry budget', async () => {
  let attempts = 0
  const answers: boolean[] = []
  const stop = probeHarmonyPush(
    {
      sendRequest: async () => {
        attempts++
        return transient
      }
    },
    (answer) => answers.push(answer),
    readPermission
  )
  await vi.runAllTimersAsync()
  expect(attempts).toBe(3)
  expect(answers).toEqual([])
  stop()
})

it('records a definitive unsupported result without retrying', async () => {
  let attempts = 0
  const answers: boolean[] = []
  const stop = probeHarmonyPush(
    {
      sendRequest: async () => {
        attempts++
        return { id: 'probe', ok: true, result: { harmonyos: false } }
      }
    },
    (answer) => answers.push(answer),
    readPermission
  )
  await vi.runAllTimersAsync()
  expect(attempts).toBe(1)
  expect(answers).toEqual([false])
  stop()
})

it('aborts in-flight work and drops replies after cleanup', async () => {
  let signal: AbortSignal | undefined
  let reply: ((value: RpcResponse) => void) | undefined
  const answers: boolean[] = []
  const stop = probeHarmonyPush(
    {
      sendRequest: async (_method, _params, options) => {
        signal = options?.signal
        return new Promise((resolve) => {
          reply = resolve
        })
      }
    },
    (answer) => answers.push(answer),
    readPermission
  )
  await vi.advanceTimersByTimeAsync(0)
  stop()
  expect(signal?.aborted).toBe(true)
  reply?.(supported)
  await vi.runAllTimersAsync()
  expect(answers).toEqual([])
})

it('cancels a scheduled retry when the subscriber stops', async () => {
  let attempts = 0
  const stop = probeHarmonyPush(
    {
      sendRequest: async () => {
        attempts++
        return transient
      }
    },
    () => {},
    readPermission
  )
  await vi.advanceTimersByTimeAsync(0)
  stop()
  await vi.runAllTimersAsync()
  expect(attempts).toBe(1)
})
