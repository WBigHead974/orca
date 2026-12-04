import { url, util } from '@kit.ArkTS'
import { webSocket } from '@kit.NetworkKit'

const MAX_REQUEST_BYTES = 1024 * 1024
const MAX_REPLY_BYTES = 8 * 1024 * 1024 + 64
const MAX_PENDING_SEND_BYTES = 4 * MAX_REQUEST_BYTES
const MAX_SOCKETS = 24

export interface HarmonySocketEvent {
  type: 'open' | 'close' | 'error' | 'message'
  payload?: string
  binary?: boolean
  code?: number
  reason?: string
}

type SocketEventSink = (id: number, event: HarmonySocketEvent) => void

class SocketConnection {
  readonly socket = webSocket.createWebSocket()
  pendingSendBytes = 0
  sending: Promise<void> = Promise.resolve()
  opened = false
}

export class HarmonySockets {
  private readonly active = new Map<number, SocketConnection>()
  private readonly base64 = new util.Base64Helper()
  private readonly encoder = new util.TextEncoder()
  private readonly emit: SocketEventSink

  constructor(emit: SocketEventSink) {
    this.emit = emit
  }

  open(id: number, address: string): void {
    if (!Number.isSafeInteger(id) || id < 1 || this.active.has(id)) {
      return
    }
    const endpoint = socketEndpoint(address)
    if (endpoint === null || this.active.size >= MAX_SOCKETS) {
      this.emit(id, { type: 'error' })
      this.emit(id, { type: 'close', code: 1006, reason: '' })
      return
    }
    const conn = new SocketConnection()
    this.active.set(id, conn)
    try {
      conn.socket.on('open', (error) => {
        if (this.active.get(id) !== conn) {
          return
        }
        if (error) {
          this.fail(id, conn)
          return
        }
        conn.opened = true
        this.emit(id, { type: 'open' })
      })
      conn.socket.on('message', (error, data) => {
        if (this.active.get(id) !== conn) {
          return
        }
        if (error) {
          this.fail(id, conn)
          return
        }
        try {
          const binary = typeof data !== 'string'
          const size = typeof data === 'string' ? this.encoder.encodeInto(data).byteLength : data.byteLength
          if (size > MAX_REPLY_BYTES) {
            this.finish(id, conn, 1009, 'Message too large')
            return
          }
          const payload = typeof data === 'string' ? data : this.base64.encodeToStringSync(new Uint8Array(data))
          this.emit(id, { type: 'message', payload, binary })
        } catch {
          this.fail(id, conn)
        }
      })
      conn.socket.on('close', (error, result) => {
        if (this.active.get(id) !== conn) {
          return
        }
        if (error) {
          this.fail(id, conn)
          return
        }
        this.finish(id, conn, result.code, result.reason.slice(0, 124))
      })
      conn.socket.on('error', () => this.fail(id, conn))
      conn.socket.connect(endpoint).then((started) => {
        if (!started) {
          this.fail(id, conn)
        }
      }).catch(() => this.fail(id, conn))
    } catch {
      this.fail(id, conn)
    }
  }

  send(id: number, payload: string, binary: boolean): void {
    const conn = this.active.get(id)
    if (conn === undefined || !conn.opened) {
      return
    }
    if (typeof payload !== 'string' || typeof binary !== 'boolean' ||
      payload.length > (binary ? Math.ceil(MAX_REQUEST_BYTES / 3) * 4 : MAX_REQUEST_BYTES)) {
      this.finish(id, conn, 1009, 'Message too large')
      return
    }
    try {
      const bytes = binary ? this.base64.decodeSync(payload) : this.encoder.encodeInto(payload)
      const size = bytes.byteLength
      if (size > MAX_REQUEST_BYTES || conn.pendingSendBytes + size > MAX_PENDING_SEND_BYTES) {
        this.finish(id, conn, 1009, 'Message too large')
        return
      }
      const data = binary ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + size) : payload
      conn.pendingSendBytes += size
      conn.sending = conn.sending.then(async () => {
        if (this.active.get(id) === conn && !(await conn.socket.send(data))) {
          this.fail(id, conn)
        }
      }).catch(() => this.fail(id, conn)).finally(() => {
        conn.pendingSendBytes -= size
      })
    } catch {
      this.fail(id, conn)
    }
  }

  close(id: number): void {
    const conn = this.active.get(id)
    if (conn !== undefined) {
      this.finish(id, conn, 1000, '')
    }
  }

  reset(): void {
    for (const conn of this.active.values()) {
      this.retire(conn)
    }
    this.active.clear()
  }

  private fail(id: number, conn: SocketConnection): void {
    if (this.active.get(id) === conn) {
      this.emit(id, { type: 'error' })
      this.finish(id, conn, 1006, '')
    }
  }

  private finish(id: number, conn: SocketConnection, code: number, reason: string): void {
    this.active.delete(id)
    this.retire(conn)
    this.emit(id, { type: 'close', code, reason })
  }

  private retire(conn: SocketConnection): void {
    try {
      conn.socket.off('open')
      conn.socket.off('message')
      conn.socket.off('error')
      conn.socket.off('close')
      conn.socket.close().catch(() => {})
    } catch {}
  }
}

function socketEndpoint(address: string): string | null {
  if (typeof address !== 'string' || address.length > 16 * 1024 || !/^wss?:\/\//i.test(address) ||
    /[\x00-\x20\x7f#\\]/.test(address)) {
    return null
  }
  try {
    const parsed = url.URL.parseURL(address)
    if ((parsed.protocol === 'ws:' || parsed.protocol === 'wss:') && parsed.hostname &&
      !parsed.username && !parsed.password) {
      return parsed.toString()
    }
  } catch {}
  return null
}
