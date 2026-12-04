import type { DeviceStoreTable } from '../../src/device-store/device-store-seal'

const MIB = 1024 * 1024
// The native store's caps (device-store-eviction.ts), repeated because that module's import graph
// reaches expo-crypto; keep them equal.
export const HARMONY_STORE_CAPS: Readonly<Record<DeviceStoreTable, number>> = {
  cache: 128 * MIB,
  draft: 16 * MIB
}
export const DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000
// Small rows still take a disk block.
const MIN_CHARGED_BYTES = 4096
const EVICT_DOWN_TO = 0.9

type IndexEntry = { bytes: number; usedAt: number }

// Per-table byte total in memory, exact once the launch pass has listed every row.
export type HarmonyTableIndex = { seeded: boolean; total: number; entries: Map<string, IndexEntry> }

export function createTableIndex(): HarmonyTableIndex {
  return { seeded: false, total: 0, entries: new Map() }
}

function chargedBytes(size: number): number {
  return Math.max(size, MIN_CHARGED_BYTES)
}

export function recordIndexedRow(
  index: HarmonyTableIndex,
  uri: string,
  size: number,
  usedAt: number
): void {
  forgetIndexedRow(index, uri)
  const bytes = chargedBytes(size)
  index.entries.set(uri, { bytes, usedAt })
  index.total += bytes
}

export function forgetIndexedRow(index: HarmonyTableIndex, uri: string): void {
  const entry = index.entries.get(uri)
  if (entry) {
    index.entries.delete(uri)
    index.total -= entry.bytes
  }
}

export function indexedHostRows(index: HarmonyTableIndex, hostUri: string): string[] {
  return Array.from(index.entries.keys()).filter((uri) => uri.startsWith(`${hostUri}/`))
}

// Drafts are never evicted, so a batch that would cross their cap is refused whole.
export function draftBatchOverCap(
  index: HarmonyTableIndex,
  ops: readonly { readonly uri: string; readonly bytes: number | null }[]
): boolean {
  if (!index.seeded) {
    return false
  }
  let projected = index.total
  const changed = new Map<string, number>()
  for (const { uri, bytes } of ops) {
    const size = bytes === null ? 0 : chargedBytes(bytes)
    projected += size - (changed.get(uri) ?? index.entries.get(uri)?.bytes ?? 0)
    changed.set(uri, size)
  }
  return projected > HARMONY_STORE_CAPS.draft
}

// Least recently used first, for eviction down to 90% of the cap.
export function leastRecentlyUsedRows(index: HarmonyTableIndex): string[] {
  return Array.from(index.entries.entries())
    .sort((a, b) => a[1].usedAt - b[1].usedAt)
    .map(([uri]) => uri)
}

export function cacheEvictionTarget(): number {
  return HARMONY_STORE_CAPS.cache * EVICT_DOWN_TO
}
