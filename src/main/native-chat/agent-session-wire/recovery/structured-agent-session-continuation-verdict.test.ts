import { expect, it, vi } from 'vitest'
import { settledVerdict } from './structured-agent-session-continuation-verdict'

it('completes after one check without spinning retries when budgetMs is NaN or non-finite', async () => {
  for (const budgetMs of [Number.NaN, 0, -50, Number.POSITIVE_INFINITY]) {
    const awaitSettlement = vi.fn(async () => undefined)
    const awaitDispatched = vi.fn(async () => undefined)
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    try {
      const outcome = await settledVerdict(
        { awaitSettlement, awaitDispatched },
        'chat-non-finite',
        'msg-non-finite',
        { dispatchState: 'pending' },
        undefined,
        budgetMs
      )
      expect(outcome).toEqual({ sessionId: 'chat-non-finite', outcome: 'pending' })
      expect(awaitSettlement).toHaveBeenCalledTimes(1)
      expect(awaitDispatched).not.toHaveBeenCalled()
      expect(setTimeoutSpy).not.toHaveBeenCalled()
    } finally {
      setTimeoutSpy.mockRestore()
    }
  }
})
