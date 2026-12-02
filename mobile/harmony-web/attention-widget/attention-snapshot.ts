import { sha256 } from '@noble/hashes/sha256'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils'
import { agentStatusGroup, type AgentListRow } from '../../src/agents/agent-list-rows'
import type { ConnectionState } from '../../src/transport/connection/connection-state'
import type { HostWorktreeInfo } from '../../src/worktree/catalog/home-worktree-info'

export const ATTENTION_MAX_AGE_MS = 120_000
const MAX_NAME_LENGTH = 80

type AttentionSource = {
  hostCatalogKnown: boolean
  hostCatalog: readonly { id: string }[]
  sortedHosts: readonly { id: string }[]
  hostStates: Readonly<Record<string, ConnectionState>>
  worktreeInfo: Readonly<
    Record<
      string,
      Pick<HostWorktreeInfo, 'agents' | 'rows' | 'catalogUnavailable' | 'countsProvenAt'>
    >
  >
  agentList: { now: number }
  activeAgents: readonly AgentListRow[]
  agentsNeedingYou: readonly AgentListRow[]
}

export function attentionTarget(row: AgentListRow): string {
  // The launcher only needs an opaque key to match against Orca's freshly read rows.
  return bytesToHex(
    sha256(utf8ToBytes(JSON.stringify([row.hostId, row.entry.worktreeId, row.entry.agent.paneKey])))
  )
}

export function attentionHostSyncAt(source: AttentionSource, hostId: string): number | undefined {
  const info = source.worktreeInfo[hostId]
  if (
    source.hostStates[hostId] !== 'connected' ||
    info?.catalogUnavailable ||
    !info?.agents ||
    !info.rows ||
    info.rows.some((row) => !row.isArchived && !Array.isArray(row.agents)) ||
    info.countsProvenAt === undefined ||
    source.agentList.now - info.countsProvenAt >= ATTENTION_MAX_AGE_MS
  ) {
    return undefined
  }
  return info.countsProvenAt
}

function cardName(name?: string): string {
  return name?.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH) ?? ''
}

function conversationName({
  conversationName,
  prompt,
  lastAssistantMessage
}: AgentListRow['entry']['agent']): string {
  const name = cardName(conversationName)
  return name === cardName(prompt) || name === cardName(lastAssistantMessage ?? undefined)
    ? ''
    : name
}

export function attentionSnapshot(source: AttentionSource, showNames: boolean) {
  if (!source.hostCatalogKnown) {
    return { state: 'unknown' as const }
  }
  if (source.hostCatalog.length === 0) {
    return { state: 'unpaired' as const }
  }
  if (source.sortedHosts.length !== source.hostCatalog.length) {
    return { state: 'unknown' as const }
  }
  let syncedAt = Infinity
  for (const { id } of source.sortedHosts) {
    const at = attentionHostSyncAt(source, id)
    if (at === undefined) {
      return { state: 'unknown' as const }
    }
    syncedAt = Math.min(syncedAt, at)
  }
  return {
    state: 'synced' as const,
    syncedAt,
    running: source.activeAgents.filter(
      (row) => !row.stale && !row.offline && agentStatusGroup(row.dotState) === 'working'
    ).length,
    needsAttention: source.agentsNeedingYou.length,
    rows: source.agentsNeedingYou
      .filter(
        ({ dotState }) =>
          dotState === 'waiting' || dotState === 'blocked' || dotState === 'permission'
      )
      .slice(0, 2)
      .map((row) => ({
        target: attentionTarget(row),
        // The in-app row title can fall back to the prompt or task text.
        title: showNames ? conversationName(row.entry.agent) : '',
        workspace: showNames ? cardName(row.entry.workspaceName) : ''
      }))
  }
}
