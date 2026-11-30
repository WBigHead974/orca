import { useState } from 'react'
import { HostProtocolGate } from '../components/host-connection/HostProtocolGate'
import { MobileWebShellScreen } from '../mobile-web-shell/MobileWebShellScreen'
import type { ShellOverlayLoad } from '../mobile-web-shell/presentation/shell-overlay-load'
import { shellScreenRoute } from '../mobile-web-shell/routing/shell-screen-route'
import { NewWorkspaceOverlay } from './NewWorkspaceOverlay'
import { newWorkspaceHostHref } from './new-workspace-overlay-route'
import { OpenHostListInstead } from './open-host-list-instead'

const LOADING: ShellOverlayLoad = { kind: 'loading', download: null }

export function NativeNewWorkspaceOverlay({ hostId }: { hostId: string }) {
  const [load, setLoad] = useState(LOADING)
  const route = shellScreenRoute({ pathname: newWorkspaceHostHref(hostId) })
  if (route === null || load.kind === 'unavailable') {
    return <OpenHostListInstead hostId={hostId} />
  }
  return (
    <NewWorkspaceOverlay load={load}>
      {/* This overlay lives outside the /h layout that normally supplies the host gate. */}
      <HostProtocolGate
        hostId={hostId}
        transparentWhilePending
        blocked={<OpenHostListInstead hostId={hostId} />}
      >
        <MobileWebShellScreen hostId={hostId} route={route} onOverlayLoad={setLoad} />
      </HostProtocolGate>
    </NewWorkspaceOverlay>
  )
}
