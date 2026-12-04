import type {
  DeviceStore,
  DeviceStoreWriteResult
} from '../../src/device-store/device-store-contract'
import type { DeviceStoreTable } from '../../src/device-store/device-store-seal'
import { DEVICE_STORE_MAX_VALUE_LENGTH } from '../../src/device-store/device-store-value-codec'
import { loadStoredHostProfiles } from '../../src/host-catalog/host-metadata-store'
import { openHarmonyDeviceStoreBackend } from './harmony-device-store-backend'
import {
  cacheEvictionTarget,
  createTableIndex,
  draftBatchOverCap,
  DRAFT_TTL_MS,
  forgetIndexedRow,
  HARMONY_STORE_CAPS,
  indexedHostRows,
  leastRecentlyUsedRows,
  recordIndexedRow
} from './harmony-device-store-index'
import {
  harmonyHostHash,
  harmonyHostHashOfRow,
  harmonyHostUri,
  harmonyRowUri,
  type HarmonyDeviceStoreBackend,
  type HarmonyStoreWrite
} from './harmony-device-store-rows'
import {
  openHarmonyDeviceStoreValue,
  sealHarmonyDeviceStoreValue
} from './harmony-device-store-seal'

const TABLES: readonly DeviceStoreTable[] = ['cache', 'draft']
const UNAVAILABLE: DeviceStoreWriteResult = { written: false, refusal: 'unavailable' }

type HarmonyDeviceStoreOptions = {
  openBackend(): ReturnType<typeof openHarmonyDeviceStoreBackend>
  // Skip the orphan sweep if the paired host list is unreadable.
  loadPairedHostIds(): Promise<readonly string[] | null>
  readonly now?: () => number
}

export function createHarmonyDeviceStore(options: HarmonyDeviceStoreOptions): DeviceStore {
  const now = options.now ?? Date.now
  const indexes = { cache: createTableIndex(), draft: createTableIndex() }
  const fencedCacheHosts = new Set<string>()
  let active: Awaited<ReturnType<typeof options.openBackend>> = null
  let tail: Promise<unknown> = Promise.resolve()
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task)
    tail = run.catch(() => undefined)
    return run
  }

  const seedIndexes = async (backend: HarmonyDeviceStoreBackend): Promise<void> => {
    if (indexes.draft.seeded) {
      return
    }
    const rows = await backend.listRows()
    for (const row of rows) {
      recordIndexedRow(indexes[row.table], row.uri, row.bytes.byteLength, row.usedAt)
    }
    indexes.cache.seeded = true
    indexes.draft.seeded = true
  }

  const open = (): Promise<'ready' | 'unavailable'> =>
    enqueue(async () => {
      if (active === null) {
        active = await options.openBackend().catch(() => null)
      }
      return active === null ? 'unavailable' : 'ready'
    })

  const wipeHost = async (
    backend: HarmonyDeviceStoreBackend,
    table: DeviceStoreTable,
    hostHash: string
  ): Promise<void> => {
    await backend.deleteHost(table, hostHash)
    const index = indexes[table]
    for (const uri of indexedHostRows(index, harmonyHostUri(table, hostHash))) {
      forgetIndexedRow(index, uri)
    }
  }

  const sweepUnpairedHosts = async (backend: HarmonyDeviceStoreBackend): Promise<boolean> => {
    const pairedHostIds = await options.loadPairedHostIds().catch(() => null)
    if (pairedHostIds === null) {
      return false
    }
    const paired = new Set(pairedHostIds.map(harmonyHostHash))
    for (const table of TABLES) {
      const orphans = new Set<string>()
      for (const uri of indexes[table].entries.keys()) {
        const hostHash = harmonyHostHashOfRow(uri)
        if (hostHash !== null && !paired.has(hostHash)) {
          orphans.add(hostHash)
        }
      }
      for (const hostHash of orphans) {
        await wipeHost(backend, table, hostHash)
      }
    }
    return true
  }

  const expireDrafts = async (backend: HarmonyDeviceStoreBackend): Promise<void> => {
    const index = indexes.draft
    const expiresBefore = now() - DRAFT_TTL_MS
    for (const [uri, entry] of index.entries) {
      if (entry.usedAt < expiresBefore) {
        await backend.deleteRow(uri)
        forgetIndexedRow(index, uri)
      }
    }
  }

  const enforceCacheCap = async (backend: HarmonyDeviceStoreBackend): Promise<void> => {
    const index = indexes.cache
    if (index.total <= HARMONY_STORE_CAPS.cache) {
      return
    }
    for (const uri of leastRecentlyUsedRows(index)) {
      if (index.total <= cacheEvictionTarget()) {
        return
      }
      await backend.deleteRow(uri)
      forgetIndexedRow(index, uri)
    }
  }

  let maintenanceComplete = false
  const runLaunchMaintenance = (): Promise<void> =>
    enqueue(async () => {
      if (active === null || maintenanceComplete) {
        return
      }
      const { backend } = active
      await seedIndexes(backend)
      const swept = await sweepUnpairedHosts(backend)
      await expireDrafts(backend)
      await enforceCacheCap(backend)
      maintenanceComplete = swept
    }).catch(() => undefined)

  void open()

  return {
    open,
    read(hostId, table, keys) {
      return enqueue(async () => {
        if (active === null) {
          return { status: 'unavailable' } as const
        }
        const { backend, key } = active
        const index = indexes[table]
        const hostHash = harmonyHostHash(hostId)
        const distinct = Array.from(new Set(keys))
        const uris = distinct.map((keyName) => harmonyRowUri(table, hostHash, keyName))
        try {
          const records = await backend.readRows(uris)
          const byKey = new Map<string, string | null>()
          for (const [at, keyName] of distinct.entries()) {
            const uri = uris[at]!
            const record = records[at]
            if (!record) {
              forgetIndexedRow(index, uri)
              continue
            }
            const value = await openHarmonyDeviceStoreValue(
              key,
              { hostId, table, key: keyName },
              record.bytes
            )
            if (value === null) {
              await backend.deleteRow(uri)
              forgetIndexedRow(index, uri)
            } else {
              recordIndexedRow(
                index,
                uri,
                record.bytes.byteLength,
                table === 'cache' ? now() : record.usedAt
              )
            }
            byKey.set(keyName, value)
          }
          return {
            status: 'ok',
            values: keys.map((keyName) => byKey.get(keyName) ?? null)
          } as const
        } catch {
          return { status: 'unavailable' } as const
        }
      })
    },
    async write(hostId, table, ops) {
      if (ops.some((op) => op.value !== null && op.value.length > DEVICE_STORE_MAX_VALUE_LENGTH)) {
        return { written: false, refusal: 'too-large' }
      }
      return enqueue(async (): Promise<DeviceStoreWriteResult> => {
        if (active === null || (table === 'cache' && fencedCacheHosts.has(hostId))) {
          return UNAVAILABLE
        }
        const { backend, key } = active
        const index = indexes[table]
        const hostHash = harmonyHostHash(hostId)
        const usedAt = now()
        const changes: HarmonyStoreWrite[] = []
        try {
          await seedIndexes(backend)
          for (const op of ops) {
            const record =
              op.value === null
                ? null
                : {
                    bytes: await sealHarmonyDeviceStoreValue(
                      key,
                      { hostId, table, key: op.key },
                      op.value
                    ),
                    usedAt
                  }
            changes.push({ uri: harmonyRowUri(table, hostHash, op.key), table, hostHash, record })
          }
          if (
            table === 'draft' &&
            draftBatchOverCap(
              index,
              changes.map(({ uri, record }) => ({
                uri,
                bytes: record?.bytes.byteLength ?? null
              }))
            )
          ) {
            return { written: false, refusal: 'over-cap' }
          }
          await backend.writeRows(changes)
          for (const { uri, record } of changes) {
            if (record === null) {
              forgetIndexedRow(index, uri)
            } else {
              recordIndexedRow(index, uri, record.bytes.byteLength, record.usedAt)
            }
          }
        } catch {
          return UNAVAILABLE
        }
        if (table === 'cache') {
          await enforceCacheCap(backend).catch(() => {
            maintenanceComplete = false
          })
        }
        return { written: true }
      })
    },
    fenceHostCache(hostId, fenced) {
      if (fenced) {
        fencedCacheHosts.add(hostId)
      } else {
        fencedCacheHosts.delete(hostId)
      }
    },
    wipeHost(hostId, tables = TABLES) {
      const hostHash = harmonyHostHash(hostId)
      return enqueue(async () => {
        if (active === null) {
          throw new Error('Harmony device store is unavailable')
        }
        try {
          for (const table of tables) {
            await wipeHost(active.backend, table, hostHash)
          }
        } catch (error) {
          maintenanceComplete = false
          throw error
        }
      })
    },
    runLaunchMaintenance
  }
}

let processStore: DeviceStore | null = null
let started = false

export const hasLocalDeviceStore = true

export function processDeviceStore(): DeviceStore {
  processStore ??= createHarmonyDeviceStore({
    openBackend: () => openHarmonyDeviceStoreBackend(localStorage),
    loadPairedHostIds: async () => (await loadStoredHostProfiles())?.map((host) => host.id) ?? null
  })
  return processStore
}

export function startDeviceStore(): void {
  if (started) {
    return
  }
  started = true
  const store = processDeviceStore()
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      void store.open()
      void store.runLaunchMaintenance()
    }
  })
  void store.runLaunchMaintenance()
}

export function wipeHostStore(hostId: string): Promise<void> {
  return processDeviceStore().wipeHost(hostId)
}
