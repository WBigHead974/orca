import { useCallback, type ReactNode } from 'react'
import { useRouter } from 'expo-router'
import type { ShellOverlayLoad } from '../mobile-web-shell/presentation/shell-overlay-load'
import { NewWorkspaceLoadingDrawer } from './NewWorkspaceLoadingDrawer'

export function NewWorkspaceOverlay({
  load,
  children
}: {
  load: ShellOverlayLoad
  children?: ReactNode
}) {
  const router = useRouter()
  // Keep the drag handler stable across download rerenders.
  const cancel = useCallback(() => router.back(), [router])
  return (
    <>
      {children}
      <NewWorkspaceLoadingDrawer
        visible={load.kind === 'loading'}
        download={load.kind === 'loading' ? load.download : null}
        onCancel={cancel}
      />
    </>
  )
}
