import { translate } from '../../src/i18n/mobile-i18n'
import { claimHarmonyBack } from './harmony-back-handler'

export type HarmonyAlertButton = {
  readonly text?: string
  readonly onPress?: () => void
  readonly style?: 'default' | 'cancel' | 'destructive'
}

export type HarmonyAlertHost = {
  readonly alert: (title: string, message?: string, buttons?: readonly HarmonyAlertButton[]) => void
  readonly dismiss: () => void
  readonly dispose: () => void
}

// A modal <dialog> in the shell document: RN Web's Alert is a no-op, so the shell draws what native would.
export function mountHarmonyAlertHost(args: {
  readonly container: HTMLElement
  // Flips with the dialog so Back can dismiss it instead of leaving the screen.
  readonly onOpenChange: (open: boolean) => void
}): HarmonyAlertHost {
  const dialog = document.createElement('dialog')
  dialog.className = 'shell-dialog'
  dialog.setAttribute('aria-labelledby', 'harmony-alert-title')
  const form = document.createElement('form')
  form.method = 'dialog'
  form.className = 'surface'
  const heading = document.createElement('h1')
  heading.id = 'harmony-alert-title'
  const body = document.createElement('p')
  const actions = document.createElement('div')
  actions.className = 'actions'
  form.append(heading, body, actions)
  dialog.append(form)
  args.container.append(dialog)

  let shown: readonly HarmonyAlertButton[] = []

  function settle(button: HarmonyAlertButton | undefined): void {
    if (dialog.open) {
      dialog.close()
    }
    const callback = button?.onPress
    shown = []
    args.onOpenChange(false)
    callback?.()
  }

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    settle(shown.find((button) => button.style === 'cancel'))
  })
  dialog.addEventListener('close', () => {
    if (shown.length > 0) {
      settle(shown.find((button) => button.style === 'cancel'))
    }
  })
  actions.addEventListener('click', (event) => {
    const target = event.target instanceof HTMLElement ? event.target.closest('button') : null
    if (target === null) {
      return
    }
    event.preventDefault()
    settle(shown[Number(target.value)])
  })

  return {
    alert(title, message, buttons = []) {
      const list = buttons.length > 0 ? buttons : [{ text: translate('common.ok', 'OK') }]
      heading.textContent = title
      body.textContent = message ?? ''
      body.hidden = !message
      actions.replaceChildren(
        ...list.map((button, index) => {
          const element = document.createElement('button')
          element.type = 'submit'
          element.value = String(index)
          element.textContent = button.text ?? ''
          element.className =
            button.style === 'cancel'
              ? 'secondary'
              : button.style === 'destructive'
                ? 'destructive'
                : ''
          element.autofocus = button.style !== 'cancel' && index === list.length - 1
          return element
        })
      )
      shown = list
      dialog.showModal()
      args.onOpenChange(true)
    },
    dismiss: () => settle(shown.find((button) => button.style === 'cancel')),
    dispose: () => {
      settle(undefined)
      dialog.remove()
    }
  }
}

let alertHost: HarmonyAlertHost | undefined
let releaseBack: (() => void) | undefined

export const Alert = {
  alert(title: string, message?: string, buttons?: readonly HarmonyAlertButton[]): void {
    alertHost ??= mountHarmonyAlertHost({
      container: document.body,
      onOpenChange(open) {
        releaseBack?.()
        releaseBack = open
          ? claimHarmonyBack(() => {
              alertHost?.dismiss()
              return true
            })
          : undefined
      }
    })
    alertHost.alert(title, message, buttons)
  }
}
