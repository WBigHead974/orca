import { speechRecognizer } from '@kit.CoreSpeechKit'
import { BusinessError } from '@kit.BasicServicesKit'

const FRAME_BYTES = 640
const FRAME_INTERVAL_MS = 20
const MAX_PENDING_FRAMES = 16
const SAMPLE_RATE = 16000
const TEXT_LIMIT = 64_000
const START_TIMEOUT_MS = 3_000
const FINISH_TIMEOUT_MS = 5_000

interface Transcript {
  revision: number
  committed: string
  tentative: string
  failure: string | null
}

export class DictationRecognizer {
  private engine?: speechRecognizer.SpeechRecognitionEngine
  private locale = ''
  private generation = 0
  private creating = false
  private active = ''
  private ready = false
  private complete = false
  private failure: string | null = null
  private revision = 0
  private committed = ''
  private tentative = ''
  private frame = new Uint8Array(FRAME_BYTES)
  private filled = 0
  private pending: Uint8Array[] = []
  private audioTimer?: number
  private finishInput?: () => void
  private settleStart?: () => void
  private settle?: () => void

  async availability(locale: string): Promise<string> {
    if (!canIUse('SystemCapability.AI.SpeechRecognizer') || locale !== 'zh-CN') {
      return 'unsupported'
    }
    if (this.creating || this.active !== '') {
      return 'busy'
    }
    if (this.engine !== undefined && locale === this.locale) {
      return 'ready'
    }
    this.reset()
    const generation = this.generation
    this.creating = true
    try {
      const engine = await speechRecognizer.createEngine({ language: locale, online: 1 })
      if (generation !== this.generation) {
        engine.shutdown()
        return 'busy'
      }
      this.engine = engine
      this.locale = locale
      return 'ready'
    } catch (error) {
      const code = (error as BusinessError).code
      return code === 1002200006 || code === 1002200008 ? 'busy' : 'unsupported'
    } finally {
      this.creating = false
    }
  }

  async start(locale: string): Promise<string> {
    const available = await this.availability(locale)
    const engine = this.engine
    if (available !== 'ready' || engine === undefined) {
      return available === 'ready' ? 'busy' : available
    }
    const id = String(++this.generation)
    this.active = id
    this.revision = 0
    this.committed = ''
    this.tentative = ''
    this.filled = 0
    this.ready = false
    this.complete = false
    this.failure = null
    try {
      const listener: speechRecognizer.RecognitionListener = {
        onStart: (session: string) => {
          if (this.active === session) {
            this.ready = true
            this.settleStart?.()
          }
        },
        onEvent: () => {},
        onResult: (session: string, result: speechRecognizer.SpeechRecognitionResult) => {
          if (this.active === session) {
            this.note(result.result, result.isFinal)
          }
        },
        onComplete: (session: string) => {
          if (this.active === session) {
            this.complete = true
            this.settle?.()
          }
        },
        onError: (session: string) => {
          if (this.active === session) {
            this.fail()
          }
        }
      }
      engine.setListener(listener)
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Speech recognition did not start')), START_TIMEOUT_MS)
        this.settleStart = () => {
          clearTimeout(timer)
          resolve()
        }
        try {
          engine.startListening({
            sessionId: id,
            audioInfo: { audioType: 'pcm', sampleRate: SAMPLE_RATE, soundChannel: 1, sampleBit: 16 },
            extraParams: { 'recognitionMode': 1 }
          })
        } catch {
          this.fail()
        }
      })
      if (this.active === id && this.ready && this.failure === null) {
        this.settleStart = undefined
        return 'started'
      }
    } catch {
      if (this.active === id) {
        this.reset()
      }
      return 'busy'
    }
    if (this.active === id) {
      this.reset()
    }
    return 'failed'
  }

  feed(data: Uint8Array): void {
    const engine = this.engine
    if (!this.ready || this.complete || engine === undefined) {
      return
    }
    try {
      let offset = 0
      while (offset < data.byteLength) {
        const size = Math.min(FRAME_BYTES - this.filled, data.byteLength - offset)
        this.frame.set(data.subarray(offset, offset + size), this.filled)
        this.filled += size
        offset += size
        if (this.filled === FRAME_BYTES) {
          if (this.pending.length >= MAX_PENDING_FRAMES) {
            this.fail()
            return
          }
          this.pending.push(this.frame)
          this.frame = new Uint8Array(FRAME_BYTES)
          this.filled = 0
        }
      }
      this.scheduleAudio()
    } catch {
      this.fail()
    }
  }

  read(): string {
    const transcript: Transcript = {
      revision: this.revision,
      committed: this.committed,
      tentative: this.tentative,
      failure: this.active === '' ? 'failed' : this.failure
    }
    return JSON.stringify(transcript)
  }

  async finish(): Promise<string> {
    const engine = this.engine
    const id = this.active
    if (engine === undefined || id === '' || this.failure !== null) {
      this.reset()
      throw new Error('Speech recognition is unavailable')
    }
    try {
      if (!this.complete) {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Speech recognition timed out')), FINISH_TIMEOUT_MS)
          this.settle = () => {
            clearTimeout(timer)
            resolve()
          }
          if (this.filled > 0) {
            this.frame.fill(0, this.filled)
            this.pending.push(this.frame)
            this.frame = new Uint8Array(FRAME_BYTES)
            this.filled = 0
          }
          this.finishInput = () => engine.finish(id)
          this.scheduleAudio()
        })
      }
      if (id !== this.active || this.failure !== null) {
        throw new Error('Speech recognition interrupted')
      }
      return this.committed
    } finally {
      if (id === this.active) {
        this.reset()
      }
    }
  }

  reset(): void {
    this.generation += 1
    const engine = this.engine
    const id = this.active
    this.engine = undefined
    this.active = ''
    this.ready = false
    this.stopAudioTimer()
    this.pending = []
    this.finishInput = undefined
    this.settleStart?.()
    this.settleStart = undefined
    this.settle?.()
    this.settle = undefined
    if (engine !== undefined) {
      if (id !== '' && !this.complete) {
        try { engine.cancel(id) } catch {}
      }
      try { engine.shutdown() } catch {}
    }
    this.committed = ''
    this.tentative = ''
    this.frame.fill(0)
  }

  private note(text: string, final: boolean): void {
    const pending = text.trim()
    if (final) {
      const separator = this.committed && pending && !this.locale.toLowerCase().startsWith('zh') ? ' ' : ''
      this.committed = (this.committed + separator + pending).slice(0, TEXT_LIMIT)
      this.tentative = ''
    } else {
      this.tentative = pending.slice(0, TEXT_LIMIT)
    }
    this.revision += 1
  }

  private scheduleAudio(): void {
    if (this.audioTimer !== undefined || (this.pending.length === 0 && this.finishInput === undefined)) {
      return
    }
    // Core Speech expects one 640-byte PCM frame every 20 ms, even when the capturer delivers a batch.
    this.audioTimer = setInterval(() => {
      if (!this.ready || this.complete) {
        this.stopAudioTimer()
        return
      }
      try {
        const frame = this.pending.shift()
        if (frame !== undefined) {
          this.engine?.writeAudio(this.active, frame)
        } else {
          const finish = this.finishInput
          this.finishInput = undefined
          finish?.()
        }
      } catch {
        this.fail()
      }
    }, FRAME_INTERVAL_MS)
  }

  private stopAudioTimer(): void {
    if (this.audioTimer !== undefined) {
      clearInterval(this.audioTimer)
      this.audioTimer = undefined
    }
  }

  private fail(): void {
    this.ready = false
    this.stopAudioTimer()
    this.failure = 'failed'
    this.settleStart?.()
    this.settle?.()
  }
}
