import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type { ShellOverlayLoad } from '../../src/mobile-web-shell/presentation/shell-overlay-load'
import { NewWorkspaceOverlay } from '../../src/new-workspace/NewWorkspaceOverlay'
import type { HarmonyRouteEntry } from './harmony-router'
import type { createHarmonyWorkspaceLayer } from './harmony-workspace-layer'

const loading: ShellOverlayLoad = { kind: 'loading', download: null }
const painted: ShellOverlayLoad = { kind: 'painted' }

export function HarmonyWorkspaceOverlay({
  workspace,
  entry
}: {
  workspace: ReturnType<typeof createHarmonyWorkspaceLayer>
  entry: HarmonyRouteEntry
}) {
  const id = useSyncExternalStore(workspace.subscribePaintedEntry, workspace.getPaintedEntryId)
  const ready = id === entry.id
  return createPortal(
    <div inert={ready}>
      <NewWorkspaceOverlay key={entry.id} load={ready ? painted : loading} />
    </div>,
    workspace.overlayContainer
  )
}
