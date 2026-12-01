import { expect, it } from 'vitest'
import { liveAgentCounts } from '../../harmony-web/live-view/live-agent-counts'

it('keeps cached agent states out of the system Live View', () => {
  expect(
    liveAgentCounts([
      { dotState: 'working', stale: true, offline: true },
      { dotState: 'working', stale: false, offline: false },
      { dotState: 'blocked', stale: false, offline: false },
      { dotState: 'done', stale: false, offline: false }
    ])
  ).toEqual({ running: 1, needsAttention: 1 })
})
