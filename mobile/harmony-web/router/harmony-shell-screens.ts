import { selectConnectableHostProfiles } from '../../src/host-catalog/host-catalog-selection'
import type { HostCatalogEntry } from '../../src/host-catalog/host-profile'
import { loadHostCatalog, updateHostNameAndEndpoint } from '../../src/host-catalog/host-store'
import { translate } from '../../src/i18n/mobile-i18n'
import { firstParam } from '../../src/navigation/route-param-reader'
import { readOfferedHostIds } from '../../src/new-workspace/new-workspace-overlay-route'
import { displayHostEndpoint } from '../../src/transport/hosts/host-endpoint'
import { resolveHostEndpointEdit } from '../../src/transport/hosts/host-endpoint-edit'
import { openExternalLink } from '../adapters/harmony-external-link'
import { localize } from '../picker-locale'
import type { HarmonyRouteEntry, HarmonyRouter } from './harmony-router'

type ShellScreenOptions = { onHostSaved?: (hostId: string, endpointChanged: boolean) => void }

const settingsMenu = [
  ['/appearance-settings', localize('Appearance', '外观')],
  ['/notifications', localize('Notifications', '通知')],
  ['/voice-settings', localize('Voice', '语音')],
  ['/terminal-settings', localize('Terminal', '终端')],
  ['/native-chat-settings', localize('Chat', '聊天')],
  ['/browser-settings', localize('Browser', '浏览器')],
  ['/troubleshoot', localize('Troubleshooting', '故障排查')],
  ['/about', localize('About', '关于')]
] as const

const settingsTitles = new Map<string, string>([
  ...settingsMenu,
  ['/settings', localize('Settings', '设置')],
  ['/new-workspace', localize('New workspace on', '选择创建工作区的电脑')],
  ['/terminal-font-settings', localize('Terminal font', '终端字体')],
  ['/terminal-keys', localize('Terminal keys', '终端按键')],
  ['/troubleshoot-issue', localize('Troubleshooting', '故障排查')],
  ['/connection-log', localize('Connection log', '连接日志')],
  ['/mobile-onboarding', localize('Getting started', '快速入门')],
  ['/notification-opt-in', localize('Notifications', '通知')]
])

function paragraph(text: string, className = ''): HTMLParagraphElement {
  const node = document.createElement('p')
  node.textContent = text
  node.className = className
  return node
}

function button(label: string, action: () => void): HTMLButtonElement {
  const node = document.createElement('button')
  node.type = 'button'
  node.className = 'secondary'
  node.textContent = label
  node.addEventListener('click', action)
  return node
}

function status(text: string): HTMLParagraphElement {
  const node = paragraph(text, 'host-endpoint')
  node.setAttribute('role', 'status')
  return node
}

function screenError(): HTMLParagraphElement {
  const node = paragraph('', 'error')
  node.setAttribute('role', 'alert')
  node.hidden = true
  return node
}

function externalButton(
  label: string,
  url: string,
  error: HTMLParagraphElement
): HTMLButtonElement {
  return button(label, async () => {
    error.hidden = true
    if (!(await openExternalLink(url))) {
      error.textContent = localize('Could not open the link. Try again.', '无法打开链接，请重试。')
      error.hidden = false
    }
  })
}

function showSettings(panel: HTMLElement, pathname: string, router: HarmonyRouter): void {
  const error = screenError()
  const support = () =>
    externalButton(localize('Support', '支持'), 'https://github.com/stablyai/orca/issues', error)

  switch (pathname) {
    case '/settings':
      panel.append(
        ...settingsMenu.map(([route, label]) => button(label, () => router.push(route))),
        externalButton(localize('Privacy policy', '隐私政策'), 'https://orca.dev/privacy', error),
        support(),
        error
      )
      break
    case '/about':
      panel.append(
        externalButton(localize('Orca website', 'Orca 网站'), 'https://orca.dev', error),
        externalButton(
          localize('Source code', '源代码'),
          'https://github.com/stablyai/orca',
          error
        ),
        error
      )
      break
    case '/appearance-settings':
      panel.append(
        paragraph(localize('Orca follows your system appearance.', 'Orca 跟随系统外观。'))
      )
      break
    case '/troubleshoot':
      panel.append(
        paragraph(
          localize(
            'Check that Orca is running on your computer and both devices are on the same network or Tailnet.',
            '请确认电脑上的 Orca 正在运行，并且两台设备已连接至同一网络或 Tailnet。'
          )
        ),
        support(),
        error
      )
      break
    default:
      panel.append(
        paragraph(localize('This screen is unavailable on HarmonyOS.', '鸿蒙版暂未提供此页面。'))
      )
  }
}

async function showWorkspacePicker(
  before: HTMLElement,
  entry: HarmonyRouteEntry,
  router: HarmonyRouter
): Promise<void> {
  const loading = status(localize('Loading computers…', '正在加载电脑…'))
  before.before(loading)
  try {
    const offered = readOfferedHostIds(firstParam(entry.params.hostIds))
    const hosts = selectConnectableHostProfiles(await loadHostCatalog())
    if (router.getSnapshot().current.id !== entry.id) {
      return
    }
    const byId = new Map(hosts.map((host) => [host.id, host]))
    const choices =
      offered.length === 0 ? hosts : [...new Set(offered)].flatMap((id) => byId.get(id) ?? [])
    const pick = (hostId: string) =>
      router.replace(`/h/${encodeURIComponent(hostId)}/new-workspace`)
    if (choices.length === 0) {
      loading.textContent = localize('No paired computers are available.', '没有可用的已配对电脑。')
      return
    }
    if (choices.length === 1 && pick(choices[0]!.id)) {
      return
    }
    loading.replaceWith(
      ...choices.map((host) => {
        const choice = button(host.name, () => pick(host.id))
        choice.classList.add('host-name')
        const endpoint = document.createElement('span')
        endpoint.className = 'host-endpoint'
        endpoint.textContent = displayHostEndpoint(host.endpoint)
        choice.append(document.createElement('br'), endpoint)
        return choice
      })
    )
  } catch {
    loading.textContent = localize('Could not load paired computers.', '无法加载已配对的电脑。')
  }
}

function textField(
  id: string,
  text: string,
  props: Partial<HTMLInputElement>
): [HTMLLabelElement, HTMLInputElement] {
  const label = document.createElement('label')
  label.htmlFor = id
  label.textContent = text
  const input = document.createElement('input')
  input.id = id
  Object.assign(input, props)
  return [label, input]
}

function hostEditForm(
  host: HostCatalogEntry,
  onSave: (endpointChanged: boolean) => void
): HTMLFormElement {
  const form = document.createElement('form')
  form.className = 'shell-form'
  form.autocomplete = 'off'
  const [nameLabel, name] = textField('shell-host-name', localize('Name', '名称'), {
    value: host.personalName ?? '',
    placeholder: host.lastKnownMachineName ?? localize('Computer name', '电脑名称'),
    autocapitalize: 'words'
  })
  const [addressLabel, address] = textField('shell-host-address', localize('Address', '地址'), {
    value: displayHostEndpoint(host.endpoint),
    inputMode: 'url',
    autocapitalize: 'off',
    spellcheck: false
  })
  const error = screenError()
  error.id = 'shell-host-edit-error'
  address.setAttribute('aria-describedby', error.id)
  const save = document.createElement('button')
  save.type = 'submit'
  save.textContent = localize('Save', '保存')
  save.disabled = true
  form.append(nameLabel, name, addressLabel, address, error, save)

  const resolveEndpoint = () => resolveHostEndpointEdit(host.endpoint, address.value, translate)
  const changedName = () => name.value.trim() !== (host.personalName ?? '')
  let saving = false
  form.addEventListener('input', () => {
    const endpoint = resolveEndpoint()
    const invalid = endpoint.kind === 'invalid'
    address.setAttribute('aria-invalid', String(invalid))
    error.hidden = !invalid
    error.textContent = invalid ? endpoint.error : ''
    save.disabled = saving || invalid || (!changedName() && endpoint.kind !== 'changed')
  })
  async function saveHost(): Promise<void> {
    const endpoint = resolveEndpoint()
    const rename = changedName()
    const endpointChanged = endpoint.kind === 'changed'
    if (saving || endpoint.kind === 'invalid' || (!rename && !endpointChanged)) {
      return
    }
    saving = true
    save.disabled = name.readOnly = address.readOnly = true
    error.hidden = true
    try {
      await updateHostNameAndEndpoint(host.id, {
        ...(rename ? { personalName: name.value.trim() || null } : {}),
        ...(endpointChanged ? { endpoint: endpoint.endpoint } : {})
      })
    } catch {
      error.textContent = localize(
        'Could not save this computer. Try again.',
        '无法保存此电脑，请重试。'
      )
      error.hidden = false
      saving = save.disabled = name.readOnly = address.readOnly = false
      return
    }
    onSave(endpointChanged)
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    void saveHost()
  })
  return form
}

async function showHostEdit(
  panel: HTMLElement,
  hostId: string,
  onSave: (endpointChanged: boolean) => void
): Promise<void> {
  const loading = status(localize('Loading computer…', '正在加载电脑…'))
  panel.append(loading)
  try {
    const host = (await loadHostCatalog()).find(({ id }) => id === hostId)
    if (!host) {
      loading.textContent = localize('This computer is no longer paired.', '此电脑已解除配对。')
      return
    }
    loading.replaceWith(hostEditForm(host, onSave))
  } catch {
    loading.textContent = localize('Could not load this computer.', '无法加载此电脑。')
  }
}

export function renderHarmonyShellScreen(
  container: HTMLElement,
  entry: HarmonyRouteEntry,
  router: HarmonyRouter,
  options: ShellScreenOptions = {}
): () => void {
  const { pathname } = entry
  const workspacePicker = pathname === '/new-workspace'
  const hostId = pathname.startsWith('/h/') ? firstParam(entry.params.hostId) : ''
  const panel = document.createElement('section')
  panel.className = 'surface'
  const heading = document.createElement('h1')
  heading.id = `shell-screen-title-${entry.id}`
  heading.tabIndex = -1
  heading.textContent = hostId
    ? localize('Edit computer', '编辑电脑')
    : (settingsTitles.get(pathname) ?? '')
  panel.setAttribute('aria-labelledby', heading.id)
  panel.append(heading)
  container.append(panel)

  if (hostId) {
    void showHostEdit(panel, hostId, (endpointChanged) => {
      options.onHostSaved?.(hostId, endpointChanged)
      if (router.getSnapshot().current.id === entry.id) {
        router.back()
      }
    })
  } else if (!workspacePicker) {
    showSettings(panel, pathname, router)
  }
  const back = button(
    workspacePicker ? localize('Cancel', '取消') : localize('Back', '返回'),
    router.back
  )
  panel.append(back)
  if (workspacePicker) {
    void showWorkspacePicker(back, entry, router)
  }
  heading.focus({ preventScroll: true })
  return () => panel.remove()
}
