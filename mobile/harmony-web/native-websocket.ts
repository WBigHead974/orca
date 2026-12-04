import { encodeBase64Bytes } from '../src/transport/encryption/base64-byte-codec'
import { harmonyNative, type HarmonySocketEvent } from './native-bridge'

const CONNECTING = 0
const OPEN = 1
const CLOSED = 3
const sockets = new Map<number, HarmonySocket>()
let nextSocketId = 0

window.orcaHarmonySocketEvent = (id, event) => {
  sockets.get(id)?.receive(event)
}

class HarmonySocket {
  readonly OPEN = OPEN
  readonly bufferedAmount = 0
  readyState = CONNECTING
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string | { base64: string } }) => void) | null = null
  onclose: ((event: { code: number; reason: string }) => void) | null = null
  onerror: (() => void) | null = null
  private readonly id = ++nextSocketId
  private readonly native = harmonyNative()

  constructor(url: string) {
    sockets.set(this.id, this)
    try {
      this.native.socketOpen(this.id, url)
    } catch {
      queueMicrotask(() => this.receive({ type: 'close', code: 1006 }))
    }
  }

  send(data: string | ArrayBuffer | ArrayBufferView): void {
    if (this.readyState !== OPEN) {
      throw new Error('WebSocket is closed')
    }
    if (typeof data === 'string') {
      this.native.socketSend(this.id, data, false)
      return
    }
    const bytes =
      data instanceof ArrayBuffer
        ? new Uint8Array(data)
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    this.native.socketSend(this.id, encodeBase64Bytes(bytes), true)
  }

  close(): void {
    if (this.readyState === CLOSED) {
      return
    }
    this.finishClose()
    this.native.socketClose(this.id)
  }

  receive(event: HarmonySocketEvent): void {
    switch (event.type) {
      case 'open':
        if (this.readyState === CONNECTING) {
          this.readyState = OPEN
          this.onopen?.()
        }
        break
      case 'message':
        if (this.readyState === OPEN) {
          this.onmessage?.({ data: event.binary ? { base64: event.payload } : event.payload })
        }
        break
      case 'error':
        this.onerror?.()
        break
      case 'close':
        this.finishClose()
        this.onclose?.({ code: event.code ?? 1006, reason: event.reason ?? '' })
        break
    }
  }

  private finishClose(): void {
    this.readyState = CLOSED
    sockets.delete(this.id)
  }
}

export function createHarmonySocket(url: string): WebSocket {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: The mobile RPC client uses only the socket state, handlers, send and close implemented here.
  return new HarmonySocket(url) as unknown as WebSocket
}
