import { PAIRING_INPUT_MAX_CHARACTERS } from '../../src/shared/remote-runtime/pairing/mobile-pairing-protocol-limits'
import type { BridgeInitRoute } from '../src/mobile-web-shell/bridge/protocol/bridge-init-route'
import {
  clearHarmonyHost,
  connectHarmonyHost,
  restoreHarmonyHost,
  type HarmonyHost
} from './runtime'
import { mountWorkspacePage, workspaceRoute, type WorkspacePage } from './workspace-page'
import { harmonyNative } from './native-bridge'

declare global {
  interface Window {
    orcaHarmonyBack?: () => boolean
  }
}

const chinese = /^zh(?:-|$)/i.test(navigator.language)
const localize = (english: string, zh: string): string => (chinese ? zh : english)

function node<T extends HTMLElement>(id: string, ctor: new () => T): T
function node(id: string): HTMLElement
function node(id: string, ctor: new () => HTMLElement = HTMLElement): HTMLElement {
  const element = document.getElementById(id)
  if (!(element instanceof ctor)) {
    throw new Error(`Missing ${id}`)
  }
  return element
}

if (chinese) {
  document.documentElement.lang = 'zh-Hans'
  const labels = {
    restoring: '正在查找已配对的电脑…',
    'pair-title': '配对电脑',
    'pair-instructions':
      '在电脑上的 Orca 中，打开「设置 → 移动端」并复制移动端配对链接。请将手机和电脑连接到同一网络，或连接到同一个 Tailnet。',
    'pair-label': '移动端配对链接',
    'pair-button': '配对',
    'paired-title': '已配对的电脑',
    'open-button': '打开工作区',
    'forget-button': '忘记此电脑',
    'retry-button': '重试已保存的连接',
    'clear-button': '清除已保存的配对',
    'workspace-loading': '正在打开工作区…',
    'notice-close': '关闭',
    'forget-title': '忘记此电脑？',
    'forget-description': '要再次从这台手机连接，请在电脑上生成新的移动端配对链接。',
    'cancel-forget': '取消',
    'confirm-forget': '忘记电脑'
  }
  for (const [id, value] of Object.entries(labels)) {
    node(id).textContent = value
  }
  node('host-view').setAttribute('aria-label', 'Orca 工作区')
}

const pairing = node('pairing')
const paired = node('paired')
const picker = node('picker')
const restoring = node('restoring')
const restoreActions = node('restore-actions')
const pickerError = node('picker-error')
const form = node('pair-form', HTMLFormElement)
const codeInput = node('pair-code', HTMLInputElement)
const pairButton = node('pair-button', HTMLButtonElement)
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

function messageOf(cause: unknown): string {
  return cause instanceof Error
    ? cause.message
    : localize('Orca could not connect to the computer.', 'Orca 无法连接到电脑。')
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
  for (const button of [pairButton, openButton, forgetButton, retryButton, clearButton]) {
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
      try {
        if (!/^https?:\/\//i.test(url)) {
          throw new Error('Unsupported external link')
        }
        harmonyNative().openExternal(url)
      } catch {
        showNotice(localize('This link could not open on HarmonyOS.', '鸿蒙版无法打开此链接。'))
      }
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
    connection = await restoreHarmonyHost()
    restoreFailed = false
  } catch (cause) {
    restoreFailed = true
    error(messageOf(cause))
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
    connection = await connectHarmonyHost(codeInput.value)
    codeInput.value = ''
  } catch (cause) {
    error(messageOf(cause))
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
    connection?.client.close()
    connection = null
    restoreFailed = false
    codeInput.value = ''
    codeInput.removeAttribute('aria-invalid')
  } catch (cause) {
    error(messageOf(cause))
  } finally {
    busy = false
    showPicker()
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault()
  void pair()
})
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

window.orcaHarmonyBack = () => {
  if (forgetDialog.open) {
    forgetDialog.close()
  } else if (!notice.hidden) {
    showNotice('')
  } else if (workspace !== null) {
    if (!workspace.back()) {
      backToPreviousRoute()
    }
  } else {
    return false
  }
  return true
}

void restore()
