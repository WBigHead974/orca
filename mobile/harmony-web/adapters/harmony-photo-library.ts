import * as z from 'zod'
import {
  BRIDGE_MEDIA_MAX_LIVE_HANDLES,
  BRIDGE_PHOTO_LIBRARY_VERB,
  mediaItemSchema,
  mediaReadParamsSchema,
  mediaReleaseParamsSchema,
  photoLibraryParamsSchema,
  type BridgeMediaSkipped
} from '../../src/mobile-web-shell/bridge/native-capabilities/bridge-media-verbs'
import type { BridgeNativeVerb } from '../../src/mobile-web-shell/bridge/native-capabilities/bridge-native-verbs'
import { BridgeNativeVerbRefusedError } from '../../src/mobile-web-shell/host-bridge/bridge-host-errors'
import { MediaHandleRegistry } from '../../src/mobile-web-shell/native-capabilities/media-handle-registry'
import { requestHarmonyNative } from '../native-request'

const photoSelectionSchema = z.strictObject({
  items: z.array(mediaItemSchema).max(BRIDGE_MEDIA_MAX_LIVE_HANDLES),
  unreadable: z.number().int().nonnegative(),
  tooLarge: z.number().int().nonnegative()
})

export const HARMONY_PHOTO_VERBS = [
  BRIDGE_PHOTO_LIBRARY_VERB,
  'native.media.read',
  'native.media.release',
  'native.media.skipped'
] as const

type HarmonyPhotoVerb = (typeof HARMONY_PHOTO_VERBS)[number]

export function isHarmonyPhotoVerb(verb: BridgeNativeVerb): verb is HarmonyPhotoVerb {
  return HARMONY_PHOTO_VERBS.some((photoVerb) => photoVerb === verb)
}

function discard(handle: string): void {
  void requestHarmonyNative('releasePhoto', handle).catch(() => {})
}

export function createHarmonyPhotoLibrary() {
  const registry = new MediaHandleRegistry({ now: Date.now, discard })
  let disposed = false
  let skipped: BridgeMediaSkipped = { count: 0, reason: null }

  return {
    dispose: () => {
      disposed = true
      registry.releaseAll()
    },
    serve: async (verb: HarmonyPhotoVerb, params: unknown) => {
      switch (verb) {
        case BRIDGE_PHOTO_LIBRARY_VERB: {
          skipped = { count: 0, reason: null }
          const { limit } = photoLibraryParamsSchema.parse(params)
          const capacity = Math.min(limit, registry.remainingCapacity())
          if (disposed || capacity < 1) {
            throw new BridgeNativeVerbRefusedError('native_media_handle_cap', 'Photos are busy')
          }
          const raw = await requestHarmonyNative('pickPhotos', capacity)
          const { items, unreadable, tooLarge } = photoSelectionSchema.parse(
            JSON.parse(raw ?? 'null')
          )
          if (disposed) {
            items.forEach(({ handle }) => discard(handle))
            return { items: [] }
          }
          skipped = {
            count: Math.min(unreadable + tooLarge, BRIDGE_MEDIA_MAX_LIVE_HANDLES),
            reason: unreadable > 0 ? 'unreadable' : tooLarge > 0 ? 'native_media_too_large' : null
          }
          return {
            items: registry.mint(items.map(({ handle, ...item }) => ({ ...item, uri: handle })))
          }
        }
        case 'native.media.read': {
          const { handle, offset, length } = mediaReadParamsSchema.parse(params)
          const { uri, start, end, eof } = registry.read(handle, offset, length)
          const base64 = await requestHarmonyNative('readPhoto', uri, start, end - start)
          return { base64, eof }
        }
        case 'native.media.release': {
          const { handle } = mediaReleaseParamsSchema.parse(params)
          return { released: registry.release(handle) }
        }
        case 'native.media.skipped':
          return skipped
      }
    }
  }
}
