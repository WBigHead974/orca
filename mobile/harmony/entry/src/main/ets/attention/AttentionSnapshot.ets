export const ATTENTION_MAX_AGE_MS = 120_000
export const ATTENTION_HOME_TARGET = 'list'
export const ATTENTION_TARGET = /^[0-9a-f]{64}$/

export interface AttentionBinding {
  wide?: string
  status: string
  syncedAt: string
  needsAttention: string
  running: string
  firstTarget: string
  firstTitle: string
  firstWorkspace: string
  secondTarget: string
  secondTitle: string
  secondWorkspace: string
}

export interface AttentionRow {
  target: string
  title?: string
  workspace?: string
}

export interface AttentionSnapshot {
  state?: string
  syncedAt?: number
  needsAttention?: number
  running?: number
  rows?: AttentionRow[]
}

export function attentionTimeIsFresh(at: number, now: number): boolean {
  return Number.isSafeInteger(at) && at > 0 && now >= at && now - at < ATTENTION_MAX_AGE_MS
}

function name(value: string | undefined): string {
  return typeof value === 'string' ? value.slice(0, 80) : ''
}

function makeBinding(snapshot: AttentionSnapshot): AttentionBinding {
  const first = snapshot.rows?.[0]
  const second = snapshot.rows?.[1]
  return {
    status: snapshot.state ?? 'unknown',
    syncedAt: String(snapshot.syncedAt ?? ''),
    needsAttention: String(snapshot.needsAttention ?? ''),
    running: String(snapshot.running ?? ''),
    firstTarget: first?.target ?? '',
    firstTitle: name(first?.title),
    firstWorkspace: name(first?.workspace),
    secondTarget: second?.target ?? '',
    secondTitle: name(second?.title),
    secondWorkspace: name(second?.workspace)
  }
}

export function attentionBinding(payload: string): AttentionBinding {
  try {
    if (payload.length <= 4096) {
      const snapshot = JSON.parse(payload) as AttentionSnapshot
      if (snapshot.state === 'unpaired') {
        return makeBinding({ state: 'unpaired' })
      }
      if (snapshot.state === 'synced' && attentionTimeIsFresh(snapshot.syncedAt ?? 0, Date.now()) &&
        Number.isSafeInteger(snapshot.running) && (snapshot.running ?? -1) >= 0 &&
        Number.isSafeInteger(snapshot.needsAttention) && (snapshot.needsAttention ?? -1) >= 0 &&
        Array.isArray(snapshot.rows) && snapshot.rows.length <= Math.min(snapshot.needsAttention ?? 0, 2) &&
        snapshot.rows.every((row) => typeof row?.target === 'string' && ATTENTION_TARGET.test(row.target))) {
        return makeBinding(snapshot)
      }
    }
  } catch {}
  return makeBinding({})
}
