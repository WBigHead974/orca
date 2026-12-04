import {
  connect as connectDirect,
  type ConnectOptions
} from '../../src/transport/rpc/direct-rpc-connect'
import { createHarmonySocket } from '../native-websocket'
import type { ConnectionState } from '../../src/transport/connection/connection-state'

export function connect(
  endpoint: string,
  deviceToken: string,
  serverPublicKeyB64: string,
  optionsOrLegacy?: ConnectOptions | ((state: ConnectionState) => void)
) {
  const options: ConnectOptions =
    typeof optionsOrLegacy === 'function'
      ? { onStateChange: optionsOrLegacy }
      : (optionsOrLegacy ?? {})
  return connectDirect(endpoint, deviceToken, serverPublicKeyB64, {
    ...options,
    createSocket: createHarmonySocket
  })
}

export type { ConnectOptions } from '../../src/transport/rpc/direct-rpc-connect'
