import { sortHostsByLastConnected } from '../src/host-catalog/host-catalog-selection'
import type { HostCatalogEntry } from '../src/host-catalog/host-profile'
import { watchHarmonyHostState } from './adapters/harmony-rpc-client-provider'
import { localize } from './picker-locale'

function button(label: string, onClick: () => void): HTMLButtonElement {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = 'secondary'
  element.textContent = label
  element.addEventListener('click', onClick)
  return element
}

export function createHarmonyHostList(
  hosts: HTMLElement,
  actionsForHost: {
    open: (href: string) => void
    edit: (href: string) => void
    forget: (hostId: string) => void
  }
) {
  let stopHostWatches: (() => void)[] = []
  return (catalog: HostCatalogEntry[]): void => {
    stopHostWatches.forEach((stop) => stop())
    stopHostWatches = []
    hosts.replaceChildren(
      ...sortHostsByLastConnected(catalog).map((host) => {
        const row = document.createElement('section')
        row.className = 'surface'
        const endpoint = document.createElement('p')
        endpoint.className = 'host-endpoint'
        endpoint.textContent = host.endpoint
        const href = `/h/${encodeURIComponent(host.id)}`
        const open = button(host.name, () => actionsForHost.open(href))
        open.disabled = host.credentialStatus !== 'ready'
        const status = document.createElement('p')
        status.className = 'host-endpoint'
        stopHostWatches.push(
          watchHarmonyHostState(host.id, (state) => {
            status.textContent =
              state === 'connected'
                ? localize('Connected', '已连接')
                : state === 'auth-failed'
                  ? localize('Pairing refused', '配对被拒绝')
                  : state === 'disconnected'
                    ? localize('Disconnected', '未连接')
                    : localize('Connecting…', '正在连接…')
          })
        )
        const actions = document.createElement('div')
        actions.className = 'actions'
        actions.append(
          button(localize('Edit', '编辑'), () => actionsForHost.edit(`${href}/edit`)),
          button(localize('Forget', '忘记'), () => actionsForHost.forget(host.id))
        )
        row.append(open, endpoint, status, actions)
        return row
      })
    )
  }
}
