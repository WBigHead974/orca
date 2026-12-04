import { describe, expect, it } from 'vitest'
import type { AgentListRow } from './agent-list-rows'
import { attentionSnapshot } from '../../harmony-web/attention-widget/attention-snapshot'

describe('HarmonyOS attention snapshot', () => {
  it('keeps message fields out of the card even when names are enabled', () => {
    const row: AgentListRow = {
      key: 'host:agent',
      hostId: 'host',
      dotState: 'waiting',
      forked: false,
      timeAt: 100_000,
      stale: false,
      offline: false,
      clearable: false,
      depth: 0,
      workers: [],
      title: 'prompt fallback',
      entry: {
        workspaceName: 'Example workspace',
        worktreeId: 'worktree',
        repo: 'repo',
        branch: 'main',
        agent: {
          paneKey: 'agent',
          parentPaneKey: null,
          state: 'waiting',
          stateStartedAt: 100_000,
          updatedAt: 100_000,
          agentType: null,
          displayName: null,
          toolName: null,
          toolInput: null,
          interrupted: false,
          prompt: 'private prompt',
          taskTitle: 'private task',
          lastAssistantMessage: 'private answer',
          conversationName: 'Example session'
        }
      }
    }
    const source = {
      hostCatalog: [{ id: 'host' }],
      hostCatalogKnown: true,
      sortedHosts: [{ id: 'host' }],
      hostStates: { host: 'connected' },
      worktreeInfo: { host: { agents: [], rows: [], countsProvenAt: 100_000 } },
      activeAgents: [],
      agentsNeedingYou: [row],
      agentList: { now: 101_000 }
    } satisfies Parameters<typeof attentionSnapshot>[0]

    expect(attentionSnapshot(source, false)).toMatchObject({ rows: [{ title: '', workspace: '' }] })
    const snapshot = attentionSnapshot(source, true)
    expect(snapshot).toMatchObject({
      rows: [{ title: 'Example session', workspace: 'Example workspace' }]
    })
    expect(JSON.stringify(snapshot)).not.toMatch(/private|prompt fallback/)
    expect(attentionSnapshot({ ...source, hostStates: { host: 'disconnected' } }, true)).toEqual({
      state: 'unknown'
    })
  })
})
