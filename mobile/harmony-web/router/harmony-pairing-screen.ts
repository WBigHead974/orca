import { PAIRING_INPUT_MAX_CHARACTERS } from '../../../src/shared/remote-runtime/pairing/mobile-pairing-protocol-limits'
import { translate } from '../../src/i18n/mobile-i18n'
import { parsePairingCode } from '../../src/pairing/pairing'
import { takePastedPairingCode } from '../../src/pairing/pasted-pairing-code'
import { requestHarmonyNative } from '../native-request'
import { connectHarmonyHost, harmonyConnectionErrorMessage } from '../runtime'
import type { HarmonyRouteEntry, HarmonyRouter } from './harmony-router'

export function isHarmonyPairingScreen(pathname: string): boolean {
  return pathname === '/pair' || pathname === '/pair-scan' || pathname === '/pair-confirm'
}

export function createHarmonyPairingScreen(router: HarmonyRouter) {
  let code = ''
  let scanError = ''
  let connecting = false

  function acceptCode(value: string, invalid: string): void {
    const offer = parsePairingCode(value)
    if (offer && offer.scope !== 'runtime') {
      code = value.trim()
      scanError = ''
      router.replace('/pair-confirm')
    } else {
      scanError = invalid
      router.replace('/pair')
    }
  }

  async function scan(current: () => boolean): Promise<void> {
    const pasted = takePastedPairingCode()
    if (pasted !== null) {
      acceptCode(
        pasted,
        translate(
          'app.pairScan.invalidPairingCode',
          'Not a valid pairing code — copy it from your computer and paste again'
        )
      )
      return
    }
    try {
      const result = await requestHarmonyNative('scanPairing')
      if (!current()) {
        return
      }
      if (result === null) {
        router.replace('/pair')
      } else {
        acceptCode(result, translate('app.pairScan.invalidQrCode', 'Not a valid Orca QR code'))
      }
    } catch {
      if (current()) {
        scanError = translate(
          'app.pairScan.allowCameraOrPaste',
          'Allow the camera to scan, or paste the code.'
        )
        router.replace('/pair')
      }
    }
  }

  function render(container: HTMLElement, entry: HarmonyRouteEntry): () => void {
    const current = () => router.getSnapshot().current.id === entry.id
    const panel = document.createElement('section')
    panel.className = 'surface'
    const title = document.createElement('h1')
    title.id = `pair-title-${entry.id}`
    panel.setAttribute('aria-labelledby', title.id)
    panel.append(title)
    const back = document.createElement('button')
    back.type = 'button'
    back.className = 'secondary'
    back.textContent = translate('common.back', 'Back')
    back.addEventListener('click', router.back)

    if (entry.pathname === '/pair-scan') {
      title.textContent = translate('app.pairScan.scanCode', 'Scan code')
      panel.append(back)
      queueMicrotask(() => {
        if (current()) {
          void scan(current)
        }
      })
    } else if (entry.pathname === '/pair-confirm' && code) {
      title.textContent = translate('app.pairConfirm.pairThisComputer', 'Pair with this computer?')
      const description = document.createElement('p')
      description.textContent = translate(
        'app.pairConfirm.onlyYourOwn',
        'Only pair with a computer you trust.'
      )
      const pair = document.createElement('button')
      pair.type = 'button'
      const pairLabel = translate('app.pairConfirm.pairButton', 'Pair')
      pair.textContent = pairLabel
      const error = document.createElement('p')
      error.className = 'error'
      error.setAttribute('role', 'alert')
      error.hidden = true
      pair.addEventListener('click', async () => {
        connecting = back.disabled = pair.disabled = true
        pair.textContent = translate('app.pairConfirm.connecting', 'Connecting…')
        error.hidden = true
        try {
          await connectHarmonyHost(code)
          if (current()) {
            router.popToHome()
          }
        } catch (cause) {
          error.textContent = harmonyConnectionErrorMessage(cause)
          error.hidden = false
        } finally {
          connecting = back.disabled = pair.disabled = false
          pair.textContent = pairLabel
        }
      })
      panel.append(description, error, pair, back)
    } else {
      title.textContent = translate('app.pairScan.pasteCodeTitle', 'Paste pairing code')
      const form = document.createElement('form')
      form.className = 'shell-form'
      form.autocomplete = 'off'
      const label = document.createElement('label')
      const input = document.createElement('input')
      input.id = `pair-code-${entry.id}`
      label.htmlFor = input.id
      label.textContent = translate(
        'app.pairScan.pasteCodeMessage',
        'Copy the code shown under the QR on your computer.'
      )
      input.type = 'password'
      input.maxLength = PAIRING_INPUT_MAX_CHARACTERS
      input.required = true
      input.autocapitalize = 'off'
      input.spellcheck = false
      const error = document.createElement('p')
      error.className = 'error'
      error.setAttribute('role', 'alert')
      error.textContent = scanError
      error.hidden = !scanError
      scanError = ''
      const submit = document.createElement('button')
      submit.type = 'submit'
      submit.textContent = translate('common.confirm', 'Confirm')
      const scanButton = document.createElement('button')
      scanButton.type = 'button'
      scanButton.className = 'secondary'
      scanButton.textContent = translate('app.pairScan.scanCode', 'Scan code')
      scanButton.addEventListener('click', () => router.replace('/pair-scan'))
      form.addEventListener('submit', (event) => {
        event.preventDefault()
        acceptCode(
          input.value,
          translate(
            'app.pairScan.invalidPairingCode',
            'Not a valid pairing code — copy it from your computer and paste again'
          )
        )
      })
      form.append(label, input, error, submit, scanButton, back)
      panel.append(form)
    }
    container.append(panel)
    return () => panel.remove()
  }

  return {
    render,
    blockBack: () => connecting,
    reset() {
      code = ''
      scanError = ''
    }
  }
}
