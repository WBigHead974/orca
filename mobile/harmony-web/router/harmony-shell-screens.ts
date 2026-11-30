import { selectConnectableHostProfiles } from '../../src/host-catalog/host-catalog-selection'
import type { HostCatalogEntry } from '../../src/host-catalog/host-profile'
import { loadHostCatalog, updateHostNameAndEndpoint } from '../../src/host-catalog/host-store'
import { translate } from '../../src/i18n/mobile-i18n'
import { firstParam } from '../../src/navigation/route-param-reader'
import { readOfferedHostIds } from '../../src/new-workspace/new-workspace-overlay-route'
import { displayHostEndpoint } from '../../src/transport/hosts/host-endpoint'
import { resolveHostEndpointEdit } from '../../src/transport/hosts/host-endpoint-edit'
import { openExternalLink } from '../adapters/harmony-external-link'
import type { HarmonyRouteEntry, HarmonyRouter } from './harmony-router'
import { button, paragraph, screenError, status, textField } from './harmony-shell-screen-elements'

type ShellScreenOptions = { onHostSaved?: (hostId: string, endpointChanged: boolean) => void }

const settingsMenu: Readonly<Record<string, () => string>> = {
  '/appearance-settings': () => translate('settings.menuItems.appearance', 'Appearance'),
  '/notifications': () => translate('settings.menuItems.notifications', 'Notifications'),
  '/voice-settings': () => translate('settings.menuItems.voice', 'Voice'),
  '/terminal-settings': () => translate('settings.menuItems.terminal', 'Terminal'),
  '/native-chat-settings': () => translate('settings.menuItems.chat', 'Chat'),
  '/browser-settings': () => translate('settings.menuItems.browser', 'Browser'),
  '/troubleshoot': () => translate('settings.menuItems.troubleshooting', 'Troubleshooting'),
  '/about': () => translate('settings.menuItems.about', 'About')
}

const screenTitles: Readonly<Record<string, () => string>> = {
  ...settingsMenu,
  '/settings': () => translate('common.settings', 'Settings'),
  '/new-workspace': () => translate('newWorkspace.hostPicker.newWorkspaceOn', 'New workspace on'),
  '/terminal-font-settings': () =>
    translate('app.terminalSettings.fontPickerTitle', 'Terminal font'),
  '/terminal-keys': () => translate('harmony.shell.terminalKeys', 'Terminal keys'),
  '/troubleshoot-issue': () => translate('diagnostics.troubleshootView.title', 'Troubleshooting'),
  '/connection-log': () =>
    translate('diagnostics.connectionDiagnosticsView.connectionLog', 'Connection log'),
  '/mobile-onboarding': () => translate('harmony.shell.gettingStarted', 'Getting started'),
  '/notification-opt-in': () => translate('settings.menuItems.notifications', 'Notifications')
}

function externalButton(
  label: string,
  url: string,
  error: HTMLParagraphElement
): HTMLButtonElement {
  return button(label, async () => {
    error.hidden = true
    if (!(await openExternalLink(url))) {
      error.textContent = translate(
        'settings.aboutScreen.openLinkFailed',
        'Could not open the link. Try again.'
      )
      error.hidden = false
    }
  })
}

function showSettings(panel: HTMLElement, pathname: string, router: HarmonyRouter): void {
  const error = screenError()
  const support = () =>
    externalButton(
      translate('settings.menuScreen.support', 'Support'),
      'https://github.com/stablyai/orca/issues',
      error
    )

  switch (pathname) {
    case '/settings':
      panel.append(
        ...Object.entries(settingsMenu).map(([route, label]) =>
          button(label(), () => router.push(route))
        ),
        externalButton(
          translate('settings.menuScreen.privacyPolicy', 'Privacy policy'),
          'https://orca.dev/privacy',
          error
        ),
        support(),
        error
      )
      break
    case '/about':
      panel.append(
        externalButton(
          translate('settings.aboutScreen.website', 'Orca website'),
          'https://orca.dev',
          error
        ),
        externalButton(
          translate('settings.aboutScreen.sourceCode', 'Orca source code'),
          'https://github.com/stablyai/orca',
          error
        ),
        error
      )
      break
    case '/troubleshoot':
      panel.append(
        paragraph(
          translate(
            'harmony.shell.networkChecks',
            'Check that Orca is running on your computer and both devices are on the same network or Tailnet.'
          )
        ),
        support(),
        error
      )
      break
    default:
      panel.append(
        paragraph(
          translate('harmony.shell.screenUnavailable', 'This screen is unavailable on HarmonyOS.')
        )
      )
  }
}

async function showWorkspacePicker(
  before: HTMLElement,
  entry: HarmonyRouteEntry,
  router: HarmonyRouter
): Promise<void> {
  const loading = status(translate('harmony.shell.loadingComputers', 'Loading computers…'))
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
      loading.textContent = translate(
        'harmony.shell.noPairedComputers',
        'No paired computers are available.'
      )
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
    loading.textContent = translate(
      'harmony.shell.loadComputersFailed',
      'Could not load paired computers.'
    )
  }
}

function hostEditForm(
  host: HostCatalogEntry,
  onSave: (endpointChanged: boolean) => void
): HTMLFormElement {
  const form = document.createElement('form')
  form.className = 'shell-form'
  form.autocomplete = 'off'
  const [nameLabel, name] = textField('shell-host-name', translate('host.edit.name', 'Name'), {
    value: host.personalName ?? '',
    placeholder:
      host.lastKnownMachineName ?? translate('harmony.shell.computerName', 'Computer name'),
    autocapitalize: 'words'
  })
  const [addressLabel, address] = textField(
    'shell-host-address',
    translate('host.edit.address', 'Address'),
    {
      value: displayHostEndpoint(host.endpoint),
      inputMode: 'url',
      autocapitalize: 'off',
      spellcheck: false
    }
  )
  const error = screenError()
  error.id = 'shell-host-edit-error'
  address.setAttribute('aria-describedby', error.id)
  const save = document.createElement('button')
  save.type = 'submit'
  save.textContent = translate('common.save', 'Save')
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
      error.textContent = translate('host.edit.couldNotSave', 'Couldn’t save this computer.')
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
  const loading = status(translate('harmony.shell.loadingComputer', 'Loading computer…'))
  panel.append(loading)
  try {
    const host = (await loadHostCatalog()).find(({ id }) => id === hostId)
    if (!host) {
      loading.textContent = translate(
        'harmony.shell.computerUnpaired',
        'This computer is no longer paired.'
      )
      return
    }
    loading.replaceWith(hostEditForm(host, onSave))
  } catch {
    loading.textContent = translate('host.edit.couldNotLoad', 'Couldn’t load this computer.')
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
    ? translate('host.edit.editComputer', 'Edit computer')
    : (screenTitles[pathname]?.() ?? '')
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
    workspacePicker ? translate('common.cancel', 'Cancel') : translate('common.back', 'Back'),
    router.back
  )
  panel.append(back)
  if (workspacePicker) {
    void showWorkspacePicker(back, entry, router)
  }
  heading.focus({ preventScroll: true })
  return () => panel.remove()
}
