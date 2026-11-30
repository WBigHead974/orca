import { translate } from '../../src/i18n/mobile-i18n'
import { openExternalLink } from '../adapters/harmony-external-link'
import type { HarmonyRouter } from './harmony-router'
import { button, paragraph, screenError } from './harmony-shell-screen-elements'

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
  '/terminal-font-settings': () =>
    translate('app.terminalSettings.fontPickerTitle', 'Terminal font'),
  '/terminal-keys': () => translate('harmony.shell.terminalKeys', 'Terminal keys'),
  '/troubleshoot-issue': () => translate('diagnostics.troubleshootView.title', 'Troubleshooting'),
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

export function renderHarmonyShellScreen(
  container: HTMLElement,
  pathname: string,
  router: HarmonyRouter
): () => void {
  const panel = document.createElement('section')
  panel.className = 'surface'
  const heading = document.createElement('h1')
  heading.id = 'shell-screen-title'
  heading.tabIndex = -1
  heading.textContent = screenTitles[pathname]?.() ?? ''
  panel.setAttribute('aria-labelledby', heading.id)
  panel.append(heading)
  showSettings(panel, pathname, router)
  panel.append(button(translate('common.back', 'Back'), router.back))
  container.append(panel)
  heading.focus({ preventScroll: true })
  return () => panel.remove()
}
