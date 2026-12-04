import type { OrcaBridgePageChannel } from '../src/mobile-web-shell/bridge/page-lifecycle/orca-bridge-page-channel'

declare const ORCA_HARMONY_SHELL_ORIGIN: string

const scope: Window & { orcaBridge?: OrcaBridgePageChannel } = window

if (window.parent !== window) {
  const channel: OrcaBridgePageChannel = {
    postMessage: (json) => window.parent.postMessage(json, ORCA_HARMONY_SHELL_ORIGIN),
    onmessage: null
  }
  scope.orcaBridge = channel
  window.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (
      event.origin === ORCA_HARMONY_SHELL_ORIGIN &&
      event.source === window.parent &&
      typeof event.data === 'string'
    ) {
      channel.onmessage?.({ data: event.data })
    }
  })
}
