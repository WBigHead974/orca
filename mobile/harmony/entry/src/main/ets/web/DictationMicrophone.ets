import { abilityAccessCtrl, common } from '@kit.AbilityKit'
import { util } from '@kit.ArkTS'
import { audio } from '@kit.AudioKit'

const SAMPLE_RATE = audio.AudioSamplingRate.SAMPLE_RATE_16000
const MAX_PCM_BYTES = 16000 * 2 * 5

interface PcmDrain {
  base64: string
  droppedBytes: number
}

interface MicrophoneRead extends PcmDrain {
  recording: boolean
  interruption: string | null
}

interface MicrophoneStop extends PcmDrain {
  stopped: boolean
}

class PcmBuffer {
  private readonly bytes = new Uint8Array(MAX_PCM_BYTES)
  private readonly base64 = new util.Base64Helper()
  private size = 0
  private droppedBytes = 0

  append(data: Uint8Array): void {
    if (data.byteLength + this.size > MAX_PCM_BYTES) {
      this.droppedBytes += data.byteLength
      return
    }
    this.bytes.set(data, this.size)
    this.size += data.byteLength
  }

  drain(limit: number): PcmDrain {
    const length = Math.min(limit, this.size)
    const base64 = length > 0 ? this.base64.encodeToStringSync(this.bytes.subarray(0, length)) : ''
    this.bytes.copyWithin(0, length, this.size)
    this.size -= length
    const result: PcmDrain = { base64, droppedBytes: this.droppedBytes }
    this.droppedBytes = 0
    return result
  }
}

export class DictationMicrophone {
  private buffer = new PcmBuffer()
  private capturer?: audio.AudioCapturer
  private queue: Promise<void> = Promise.resolve()
  private generation = 0
  private interruption: string | null = null
  private recording = false
  private readonly keepAwake: (active: boolean) => Promise<void>
  private readonly onPcm: (data: Uint8Array) => void

  constructor(keepAwake: (active: boolean) => Promise<void>, onPcm: (data: Uint8Array) => void) {
    this.keepAwake = keepAwake
    this.onPcm = onPcm
  }

  start(context: common.UIAbilityContext, rate: number): Promise<string> {
    const generation = ++this.generation
    const start = this.queue.then(async () => {
      await this.close()
      this.buffer = new PcmBuffer()
      this.interruption = null
      if (generation !== this.generation || rate !== SAMPLE_RATE ||
        !canIUse('SystemCapability.Multimedia.Audio.Capturer')) {
        return 'undetermined'
      }
      try {
        const permission = await abilityAccessCtrl.createAtManager().requestPermissionsFromUser(
          context, ['ohos.permission.MICROPHONE']
        )
        if (permission.authResults[0] !== abilityAccessCtrl.GrantStatus.PERMISSION_GRANTED) {
          return 'denied'
        }
      } catch {
        return 'undetermined'
      }
      if (generation !== this.generation) {
        return 'granted'
      }
      try {
        const options: audio.AudioCapturerOptions = {
          streamInfo: {
            samplingRate: SAMPLE_RATE,
            channels: audio.AudioChannel.CHANNEL_1,
            sampleFormat: audio.AudioSampleFormat.SAMPLE_FORMAT_S16LE,
            encodingType: audio.AudioEncodingType.ENCODING_TYPE_RAW
          },
          capturerInfo: { source: audio.SourceType.SOURCE_TYPE_VOICE_RECOGNITION, capturerFlags: 0 }
        }
        const input = await audio.createAudioCapturer(options)
        this.capturer = input
        if (generation === this.generation) {
          input.on('readData', (buffer: ArrayBuffer) => {
            if (generation === this.generation) {
              const data = new Uint8Array(buffer)
              this.buffer.append(data)
              this.onPcm(data)
            }
          })
          input.on('audioInterrupt', (event: audio.InterruptEvent) => {
            if (generation === this.generation && (event.hintType === audio.InterruptHint.INTERRUPT_HINT_STOP ||
              event.hintType === audio.InterruptHint.INTERRUPT_HINT_PAUSE)) {
              this.interrupt('began')
            }
          })
          await input.start()
          if (generation === this.generation) {
            this.recording = true
            await this.keepAwake(true).catch(() => {})
            return generation === this.generation ? 'started' : 'granted'
          }
        }
      } catch {}
      await this.close()
      return 'granted'
    })
    this.queue = start.then(() => {}, () => {})
    return start
  }

  read(limit: number): string {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PCM_BYTES) {
      throw new Error('Invalid PCM read size')
    }
    const drain = this.buffer.drain(limit)
    const result: MicrophoneRead = {
      base64: drain.base64,
      droppedBytes: drain.droppedBytes,
      recording: this.recording,
      interruption: this.interruption
    }
    this.interruption = null
    return JSON.stringify(result)
  }

  async stop(): Promise<string> {
    const stopped = this.recording
    await this.interrupt(null)
    const drain = this.buffer.drain(MAX_PCM_BYTES)
    const result: MicrophoneStop = { base64: drain.base64, droppedBytes: drain.droppedBytes, stopped }
    return JSON.stringify(result)
  }

  interrupt(reason: string | null): Promise<void> {
    this.generation += 1
    this.recording = false
    this.interruption = reason
    const close = this.queue.then(() => this.close())
    this.queue = close.catch(() => {})
    return close
  }

  private async close(): Promise<void> {
    const input = this.capturer
    this.capturer = undefined
    this.recording = false
    if (input !== undefined) {
      try { await input.stop() } catch {}
      try { await input.release() } catch {}
      await this.keepAwake(false).catch(() => {})
    }
  }
}
