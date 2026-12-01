import { agentStatusGroup, type AgentListRow } from '../../src/agents/agent-list-rows'

type AgentState = Pick<AgentListRow, 'dotState' | 'stale' | 'offline'>

export function liveAgentCounts(rows: readonly AgentState[]) {
  let running = 0
  let needsAttention = 0
  for (const row of rows) {
    if (row.stale || row.offline) {
      continue
    }
    const group = agentStatusGroup(row.dotState)
    if (group === 'working') {
      running++
    } else if (group === 'needs-you') {
      needsAttention++
    }
  }
  return { running, needsAttention }
}
