import { PAIRING_INPUT_MAX_CHARACTERS } from '../../src/shared/remote-runtime/pairing/mobile-pairing-protocol-limits'
import { loadHostCatalog } from '../src/host-catalog/host-store'
import type { HostCatalogEntry } from '../src/host-catalog/host-profile'
import { firstParam } from '../src/navigation/route-param-reader'
import { parsePairingCode } from '../src/pairing/pairing'
import { installHarmonyBackHandler } from './adapters/harmony-back-handler'
import {
  forgetHarmonyHostClient,
  mountHarmonyRpcPool
} from './adapters/harmony-rpc-client-provider'
import { requestHarmonyNative } from './native-request'
import { node } from './picker-elements'
import { createHarmonyHostList } from './picker-host-list'
import { localize, pairingErrorMessage } from './picker-locale'
import { createHarmonyRouter } from './router/harmony-router'
import { renderHarmonyShellScreen } from './router/harmony-shell-screens'
import { createHarmonyWorkspaceLayer } from './router/harmony-workspace-layer'
import { clearHarmonyHost, connectHarmonyHost, restoreHarmonyCatalog } from './runtime'
import { syncHarmonyWindow } from './window-chrome'
import { workspaceRoute } from './workspace-page'

const picker = node('picker')
const pairing = node('pairing')
const paired = node('paired')
const restoreActions = node('restore-actions')
const restoring = node('restoring')
const pickerError = node('picker-error')
const form = node('pair-form', HTMLFormElement)
const codeInput = node('pair-code', HTMLInputElement)
const pairButton = node('pair-button', HTMLButtonElement)
const scanButton = node('scan-button', HTMLButtonElement)
const forgetDialog = node('forget-dialog', HTMLDialogElement)
const shellScreen = node('shell-screen')
const overlay = node('shell-overlay', HTMLDialogElement)
const router = createHarmonyRouter({ resolveWorkspaceRoute: workspaceRoute })
const workspace = createHarmonyWorkspaceLayer(router)
const renderHosts = createHarmonyHostList(node('host-list'), {
  open: (href) => {
    error('')
    router.push(href)
  },
  edit: (href) => router.push(href),
  forget: confirmForget
})
let catalog: HostCatalogEntry[] = []
let closeScreen: (() => void) | undefined
let restoreFailed = false
let busy = true
let forgetHostId: string | null = null

codeInput.maxLength = PAIRING_INPUT_MAX_CHARACTERS

function error(message: string): void {
  pickerError.textContent = message
  pickerError.hidden = message === ''
}

function isPairScreen(pathname: string): boolean {
  return pathname === '/pair' || pathname === '/pair-scan' || pathname === '/pair-confirm'
}

function updatePicker(): void {
  const path = router.getSnapshot().current.pathname
  const pairScreen = isPairScreen(path)
  paired.hidden = pairScreen || catalog.length === 0
  pairing.hidden = !pairScreen && (busy || restoreFailed || catalog.length > 0)
  restoring.hidden = !busy || !paired.hidden || !pairing.hidden
  restoreActions.hidden = !restoreFailed
  pairButton.disabled = scanButton.disabled = codeInput.readOnly = busy
}

function setCatalog(next: HostCatalogEntry[]): void {
  catalog = next
  renderHosts(next)
  updatePicker()
}

function refreshCatalog(): void {
  void loadHostCatalog()
    .then(setCatalog)
    .catch((cause: unknown) => error(pairingErrorMessage(cause)))
}

function renderRoute(): void {
  closeScreen?.()
  closeScreen = undefined
  const entry = router.getSnapshot().current
  const pairScreen = isPairScreen(entry.pathname)
  const workspaceOverlay = entry.kind === 'workspace' && entry.pathname.endsWith('/new-workspace')
  picker.hidden = !(
    entry.kind === 'home' ||
    entry.kind === 'overlay' ||
    pairScreen ||
    workspaceOverlay
  )
  shellScreen.hidden = true
  updatePicker()
  if (entry.kind === 'workspace') {
    closeScreen = workspace.open(entry, error)
  } else if (entry.kind === 'overlay') {
    const remove = renderHarmonyShellScreen(overlay, entry, router)
    overlay.setAttribute('aria-labelledby', `shell-screen-title-${entry.id}`)
    overlay.showModal()
    closeScreen = () => {
      overlay.close()
      remove()
    }
  } else if (pairScreen) {
    const code = firstParam(entry.params.code)
    if (code && code.length <= PAIRING_INPUT_MAX_CHARACTERS) {
      codeInput.value = code
    }
    if (entry.pathname === '/pair-scan') {
      void scan(entry.id)
    }
  } else if (entry.kind === 'screen') {
    shellScreen.hidden = false
    closeScreen = renderHarmonyShellScreen(shellScreen, entry, router, {
      onHostSaved(hostId, endpointChanged) {
        if (endpointChanged) {
          forgetHarmonyHostClient(hostId)
        }
        refreshCatalog()
      }
    })
  }
}

async function restore(): Promise<void> {
  try {
    await mountHarmonyRpcPool()
    setCatalog(await restoreHarmonyCatalog())
    restoreFailed = false
  } catch (cause) {
    restoreFailed = true
    error(pairingErrorMessage(cause))
  } finally {
    busy = false
    updatePicker()
  }
}

async function pair(): Promise<void> {
  if (busy) {
    return
  }
  busy = true
  error('')
  const before = router.getSnapshot().current.id
  updatePicker()
  try {
    const id = await connectHarmonyHost(codeInput.value)
    codeInput.value = ''
    setCatalog(await loadHostCatalog())
    if (router.getSnapshot().current.id === before) {
      router.popToHome()
      router.push(`/h/${encodeURIComponent(id)}`)
    }
  } catch (cause) {
    error(pairingErrorMessage(cause))
    codeInput.setAttribute('aria-invalid', 'true')
  } finally {
    busy = false
    updatePicker()
  }
}

async function scan(routeId: number): Promise<void> {
  if (busy) {
    return
  }
  busy = true
  error('')
  updatePicker()
  const current = () => router.getSnapshot().current.id === routeId
  try {
    const code = await requestHarmonyNative('scanPairing')
    if (!current()) {
      return
    }
    const offer = code === null ? null : parsePairingCode(code)
    if (code && offer && offer.scope !== 'runtime') {
      router.replace('/pair-confirm')
      codeInput.value = code.trim()
      codeInput.removeAttribute('aria-invalid')
    } else {
      router.replace('/pair')
      if (code !== null) {
        error(localize('Scan an Orca mobile pairing QR code.', '请扫描 Orca 移动端配对二维码。'))
      }
    }
  } catch {
    if (current()) {
      router.replace('/pair')
      error(
        localize(
          'Could not scan the QR code. Paste the pairing link instead.',
          '无法扫描二维码，请粘贴配对链接。'
        )
      )
    }
  } finally {
    busy = false
    updatePicker()
  }
}

function confirmForget(hostId: string | null): void {
  forgetHostId = hostId
  forgetDialog.returnValue = ''
  forgetDialog.showModal()
}

async function forget(hostId: string | null): Promise<void> {
  busy = true
  updatePicker()
  try {
    await clearHarmonyHost(hostId)
    setCatalog(await loadHostCatalog())
    restoreFailed = false
    error('')
  } catch (cause) {
    error(pairingErrorMessage(cause))
  } finally {
    busy = false
    updatePicker()
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault()
  void pair()
})
scanButton.addEventListener('click', () => router.replace('/pair-scan'))
codeInput.addEventListener('input', () => {
  codeInput.removeAttribute('aria-invalid')
  error('')
})
forgetDialog.addEventListener('close', () => {
  if (forgetDialog.returnValue === 'forget' && !busy) {
    void forget(forgetHostId)
  }
})
overlay.addEventListener('cancel', (event) => {
  event.preventDefault()
  router.back()
})
node('settings-button').addEventListener('click', () => router.push('/settings'))
node('pair-more-button').addEventListener('click', () => router.push('/pair'))
node('new-workspace-button').addEventListener('click', () => router.push('/new-workspace'))
node('clear-button').addEventListener('click', () => confirmForget(null))
node('retry-button').addEventListener('click', () => {
  if (!busy) {
    busy = true
    void restore()
  }
})

installHarmonyBackHandler({
  fallbacks: [
    () => {
      if (forgetDialog.open) {
        forgetDialog.close()
        return true
      }
      return overlay.open ? router.back() : false
    },
    workspace.dismissNotice,
    workspace.back,
    router.back
  ]
})
router.subscribe(renderRoute)
syncHarmonyWindow()
void restore()
