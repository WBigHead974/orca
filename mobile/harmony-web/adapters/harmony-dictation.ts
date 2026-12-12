import {
  audioReadParamsSchema,
  audioReadResultSchema,
  audioStartParamsSchema,
  audioStopResultSchema
} from '../../src/mobile-web-shell/bridge/native-capabilities/bridge-audio-verbs'
import type { BridgeNativeVerb } from '../../src/mobile-web-shell/bridge/native-capabilities/bridge-native-verbs'
import {
  BRIDGE_SPEECH_FAILURES,
  BRIDGE_SPEECH_STATUSES,
  BRIDGE_SPEECH_VERB,
  speechParamsSchema,
  speechReadResultSchema
} from '../../src/mobile-web-shell/bridge/native-capabilities/bridge-speech-verbs'
import { BridgeNativeVerbRefusedError } from '../../src/mobile-web-shell/host-bridge/bridge-host-errors'
import { loadDictationEnginePreference } from '../../src/storage/dictation-engine-preference'
import { requestHarmonyNative } from '../native-request'

const audioVerbs = ['native.audio.start', 'native.audio.read', 'native.audio.stop'] as const

export function isHarmonyAudioVerb(verb: BridgeNativeVerb): verb is (typeof audioVerbs)[number] {
  return audioVerbs.some((audioVerb) => audioVerb === verb)
}

let microphoneOwner: symbol | undefined
let speechOwner: symbol | undefined

function offlineSpeechLocale(locale: string): string | null {
  return /^zh(?:-hans)?(?:-cn)?$/i.test(locale) ? 'zh-CN' : null
}

export function createHarmonyDictation() {
  const owner = Symbol()
  let disposed = false

  async function stopAudio() {
    if (microphoneOwner !== owner) {
      return { stopped: false, base64: '', droppedBytes: 0 }
    }
    microphoneOwner = undefined
    const result = await requestHarmonyNative('dictationAudio', 'stop', 0)
    return audioStopResultSchema.parse(JSON.parse(result ?? 'null'))
  }

  async function cancelSpeech() {
    if (speechOwner === owner) {
      speechOwner = undefined
      await requestHarmonyNative('dictationSpeech', 'cancel', '')
    }
  }

  return {
    dispose: () => {
      disposed = true
      void stopAudio().catch(() => {})
      void cancelSpeech().catch(() => {})
    },
    serveAudio: async (verb: (typeof audioVerbs)[number], params: unknown) => {
      switch (verb) {
        case 'native.audio.start': {
          const { sampleRate } = audioStartParamsSchema.parse(params)
          const preference = await loadDictationEnginePreference()
          if (disposed || document.hidden || (preference === 'phone' && speechOwner !== owner)) {
            return { started: false, sampleRate, permission: 'undetermined' }
          }
          microphoneOwner = owner
          try {
            const status = await requestHarmonyNative('dictationAudio', 'start', sampleRate)
            return {
              started: status === 'started' && microphoneOwner === owner,
              sampleRate,
              permission:
                status === 'started' || status === 'granted'
                  ? 'granted'
                  : status === 'denied'
                    ? 'denied'
                    : 'undetermined'
            }
          } catch (error) {
            void stopAudio().catch(() => {})
            throw error
          }
        }
        case 'native.audio.read': {
          if (microphoneOwner !== owner) {
            throw new BridgeNativeVerbRefusedError(
              'native_audio_not_capturing',
              'Microphone is closed'
            )
          }
          const { maxBytes } = audioReadParamsSchema.parse(params)
          const result = await requestHarmonyNative('dictationAudio', 'read', maxBytes)
          return audioReadResultSchema.parse(JSON.parse(result ?? 'null'))
        }
        case 'native.audio.stop':
          return stopAudio()
      }
    },
    serveSpeech: async (params: unknown) => {
      const call = speechParamsSchema.parse(params)
      switch (call.action) {
        case 'status': {
          const preference = await loadDictationEnginePreference()
          const locale = offlineSpeechLocale(call.locale)
          const nativeStatus =
            preference === 'computer' || disposed || document.hidden || locale === null
              ? null
              : await requestHarmonyNative('dictationSpeech', 'status', locale).catch(() => null)
          const status =
            BRIDGE_SPEECH_STATUSES.find((value) => value === nativeStatus) ?? 'unsupported'
          return { status, locale: status === 'ready' ? locale : null, preference }
        }
        case 'start': {
          const locale = offlineSpeechLocale(call.locale)
          if (locale === null) {
            return { started: false, locale: null, reason: 'unsupported' }
          }
          if (disposed || document.hidden || speechOwner !== undefined) {
            return { started: false, locale: null, reason: 'busy' }
          }
          speechOwner = owner
          const status = await requestHarmonyNative('dictationSpeech', 'start', locale).catch(
            () => null
          )
          if (status === 'started' && speechOwner === owner) {
            return { started: true, locale, reason: null }
          }
          await cancelSpeech().catch(() => {})
          const reason = BRIDGE_SPEECH_FAILURES.find((value) => value === status) ?? 'failed'
          return { started: false, locale: null, reason }
        }
        case 'read': {
          if (speechOwner !== owner) {
            return { revision: 0, committed: '', tentative: '', failure: 'failed' }
          }
          const result = await requestHarmonyNative('dictationSpeech', 'read', '')
          return speechReadResultSchema.parse(JSON.parse(result ?? 'null'))
        }
        case 'finish': {
          if (speechOwner !== owner) {
            return { text: null, failure: 'failed' }
          }
          try {
            const text = await requestHarmonyNative('dictationSpeech', 'finish', '')
            return { text: text ?? '', failure: null }
          } catch {
            return { text: null, failure: 'failed' }
          } finally {
            await cancelSpeech().catch(() => {})
          }
        }
        case 'cancel':
          await cancelSpeech()
          return {}
      }
    }
  }
}

export const HARMONY_DICTATION_GRANTS = [...audioVerbs, BRIDGE_SPEECH_VERB]
