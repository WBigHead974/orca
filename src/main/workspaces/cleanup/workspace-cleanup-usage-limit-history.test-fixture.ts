import type Database from '../../sqlite/sync-database'
import { agentJournalItemKey } from '../../../shared/agent-session/journal/agent-session-journal-item-key'

// These rows exercise index selectivity. The turns and limit events use the journal writer.
export function seedUsageLimitInfoStatuses(
  db: Database.Database,
  { sessionId, epoch }: { sessionId: string; epoch: string },
  {
    count,
    idPrefix,
    textPrefix,
    at,
    turnItemId
  }: {
    count: number
    idPrefix: string
    textPrefix: string
    at: number
    turnItemId: string
  }
): void {
  if (count === 0) {
    return
  }
  const insertInfoStatus = db.prepare(
    `INSERT INTO journal_items(
           session_id,epoch,item_id,ordinal,revision,sequence,sequence_index,owner_fence,
           root,hidden,turn_item_id,turn_scope_kind,kind,payload_json
         ) VALUES(?,?,?,?,1,?,0,1,1,0,?,'turn','status',?)`
  )
  const chatHead = db.prepare(
    'SELECT last_sequence FROM journal_chat_state WHERE session_id=? AND epoch=?'
  )
  const advanceChat = db.prepare(
    'UPDATE journal_chat_state SET last_sequence=?, last_activity_at=MAX(last_activity_at,?) WHERE session_id=? AND epoch=?'
  )
  const firstSequence = Number(chatHead.get(sessionId, epoch)?.last_sequence) + 1
  for (let index = 0; index < count; index++) {
    const itemId = agentJournalItemKey({ provider: 'orca', clientMessageId: `${idPrefix}${index}` })
    const sequence = firstSequence + index
    insertInfoStatus.run(
      sessionId,
      epoch,
      itemId,
      sequence,
      sequence,
      turnItemId,
      JSON.stringify({
        itemId,
        revision: 1,
        body: { kind: 'status', tone: 'info', text: `${textPrefix}${index}` },
        sequence,
        observedAt: at + index,
        turnScope: { kind: 'turn', turnItemId }
      })
    )
  }
  advanceChat.run(firstSequence + count - 1, at + count - 1, sessionId, epoch)
}
