import { PAIRING_INPUT_MAX_CHARACTERS } from '../../src/shared/remote-runtime/pairing/mobile-pairing-protocol-limits'
import { parsePairingCode } from '../src/pairing/pairing'
import type { BridgeInitRoute } from '../src/mobile-web-shell/bridge/protocol/bridge-init-route'
import {
  clearHarmonyHost,
  connectHarmonyHost,
  restoreHarmonyHost,
  type HarmonyHost
} from './runtime'
import { mountWorkspacePage, workspaceRoute, type WorkspacePage } from './workspace-page'
import { syncHarmonyWindow } from './window-chrome'
import { requestHarmonyNative } from './native-request'
import { localize, pairingErrorMessage } from './picker-locale'
import { installHarmonyBackHandler } from './adapters/harmony-back-handler'
import { mountHarmonyRpcPool } from './adapters/harmony-rpc-client-provider'
import { openExternalLink } from './adapters/harmony-external-link'

import { node } from './picker-elements'

const pairing = node('pairing')
const paired = node('paired')
const picker = node('picker')
const restoring = node('restoring')
const restoreActions = node('restore-actions')
const pickerError = node('picker-error')
const form = node('pair-form', HTMLFormElement)
const codeInput = node('pair-code', HTMLInputElement)
const pairButton = node('pair-button', HTMLButtonElement)
const scanButton = node('scan-button', HTMLButtonElement)
const openButton = node('open-button', HTMLButtonElement)
const forgetButton = node('forget-button', HTMLButtonElement)
const clearButton = node('clear-button', HTMLButtonElement)
const retryButton = node('retry-button', HTMLButtonElement)
const forgetDialog = node('forget-dialog', HTMLDialogElement)
const hostView = node('host-view')
const frameContainer = node('workspace-frame')
const loading = node('workspace-loading')
const notice = node('workspace-notice')
const idlePairLabel = pairButton.textContent
let connection: HarmonyHost | null = null
let workspace: WorkspacePage | null = null
let routes: BridgeInitRoute[] = []
let busy = false
let restoreFailed = false

codeInput.maxLength = PAIRING_INPUT_MAX_CHARACTERS

function error(message: string): void {
  pickerError.textContent = message
  pickerError.hidden = message === ''
}

function updatePicker(): void {
  restoring.hidden = !busy || !pairing.hidden || !paired.hidden
  if (!busy) {
    pairing.hidden = connection !== null || restoreFailed
    paired.hidden = connection === null
    restoreActions.hidden = !restoreFailed
    if (connection !== null) {
      node('host-name').textContent = connection.host.name
      node('host-endpoint').textContent = connection.host.endpoint
    }
  }
  for (const button of [
    pairButton,
    scanButton,
    openButton,
    forgetButton,
    retryButton,
    clearButton
  ]) {
    button.disabled = busy
  }
  codeInput.readOnly = busy
}

function showNotice(text: string): void {
  node('notice-text').textContent = text
  notice.hidden = text === ''
}

function showPicker(): void {
  workspace?.dispose()
  workspace = null
  routes = []
  hostView.hidden = true
  picker.hidden = false
  showNotice('')
  updatePicker()
}

function backToPreviousRoute(): void {
  routes.pop()
  const previous = routes.at(-1)
  if (previous === undefined) {
    showPicker()
    openButton.focus()
  } else {
    openWorkspace(previous)
  }
}

function openWorkspace(route: BridgeInitRoute): void {
  const current = connection
  if (current === null) {
    return
  }
  workspace?.dispose()
  picker.hidden = true
  hostView.hidden = false
  loading.hidden = false
  showNotice('')
  workspace = mountWorkspacePage({
    container: frameContainer,
    connection: current,
    route,
    onNavigate: (href, replace) => {
      const [path] = href.split('?')
      if (path === '/' || path === '/pair' || path === '/pair-scan') {
        showPicker()
        return
      }
      const next = workspaceRoute(href, current.host.id)
      if (next === null) {
        showNotice(localize('This screen is unavailable on HarmonyOS.', '此页面暂未在鸿蒙版提供。'))
        return
      }
      if (replace) {
        routes.pop()
      }
      routes.push(next)
      openWorkspace(next)
    },
    onBack: backToPreviousRoute,
    onPaint: () => {
      loading.hidden = true
    },
    onFault: () => {
      showPicker()
      error(localize('Workspaces could not open. Try again.', '无法打开工作区，请重试。'))
      openButton.focus()
    },
    onExternalLink: (url) => {
      void openExternalLink(url).then((opened) => {
        if (!opened) {
          showNotice(localize('This link could not open on HarmonyOS.', '鸿蒙版无法打开此链接。'))
        }
      })
    }
  })
}

function openHome(): void {
  if (connection !== null) {
    const route = workspaceRoute(`/h/${encodeURIComponent(connection.host.id)}`, connection.host.id)
    if (route !== null) {
      error('')
      routes = [route]
      openWorkspace(route)
    }
  }
}

async function restore(): Promise<void> {
  if (busy) {
    return
  }
  busy = true
  error('')
  updatePicker()
  try {
    await mountHarmonyRpcPool()
    const restored = await restoreHarmonyHost()
    connection?.dispose()
    connection = restored
    restoreFailed = false
  } catch (cause) {
    restoreFailed = true
    error(pairingErrorMessage(cause))
  } finally {
    busy = false
    updatePicker()
  }
  if (connection !== null) {
    openHome()
  }
}

async function pair(): Promise<void> {
  if (busy) {
    return
  }
  busy = true
  error('')
  codeInput.removeAttribute('aria-invalid')
  updatePicker()
  const progress = window.setTimeout(() => {
    pairButton.textContent = localize('Connecting…', '正在连接…')
  }, 200)
  try {
    const pairedHost = await connectHarmonyHost(codeInput.value)
    connection?.dispose()
    connection = pairedHost
    codeInput.value = ''
  } catch (cause) {
    error(pairingErrorMessage(cause))
    codeInput.setAttribute('aria-invalid', 'true')
  } finally {
    window.clearTimeout(progress)
    pairButton.textContent = idlePairLabel
    busy = false
    updatePicker()
  }
  if (connection !== null) {
    openHome()
  }
}

async function forget(): Promise<void> {
  busy = true
  error('')
  updatePicker()
  try {
    await clearHarmonyHost()
    connection?.dispose()
    connection = null
    restoreFailed = false
    codeInput.value = ''
    codeInput.removeAttribute('aria-invalid')
  } catch (cause) {
    error(pairingErrorMessage(cause))
  } finally {
    busy = false
    showPicker()
  }
}

async function scan(): Promise<void> {
  if (busy) {
    return
  }
  busy = true
  error('')
  updatePicker()
  try {
    const code = await requestHarmonyNative('scanPairing')
    if (code === null) {
      return
    }
    const offer = parsePairingCode(code)
    if (!offer || offer.scope === 'runtime') {
      error(localize('Scan an Orca mobile pairing QR code.', '请扫描 Orca 移动端配对二维码。'))
      return
    }
    codeInput.value = code.trim()
    codeInput.removeAttribute('aria-invalid')
  } catch {
    error(
      localize(
        'Could not scan the QR code. Paste the pairing link instead.',
        '无法扫描二维码，请粘贴配对链接。'
      )
    )
    return
  } finally {
    busy = false
    updatePicker()
  }
  pairButton.focus()
}

form.addEventListener('submit', (event) => {
  event.preventDefault()
  void pair()
})
scanButton.addEventListener('click', () => void scan())
codeInput.addEventListener('input', () => {
  codeInput.removeAttribute('aria-invalid')
  error('')
})
forgetDialog.addEventListener('close', () => {
  if (forgetDialog.returnValue === 'forget' && !busy) {
    void forget()
  }
})
function confirmForget(): void {
  forgetDialog.returnValue = ''
  forgetDialog.showModal()
}
openButton.addEventListener('click', openHome)
forgetButton.addEventListener('click', confirmForget)
clearButton.addEventListener('click', confirmForget)
retryButton.addEventListener('click', () => {
  void restore()
})
node('notice-close').addEventListener('click', () => showNotice(''))

function handlePickerBack(): boolean {
  if (forgetDialog.open) {
    forgetDialog.close()
  } else if (!notice.hidden) {
    showNotice('')
  } else if (workspace) {
    if (!workspace.back()) {
      backToPreviousRoute()
    }
  } else {
    return false
  }
  return true
}

installHarmonyBackHandler({ fallbacks: [handlePickerBack] })
syncHarmonyWindow()
void restore()
