import { util } from '@kit.ArkTS'
import { fileIo } from '@kit.CoreFileKit'
import { photoAccessHelper } from '@kit.MediaLibraryKit'
import { image } from '@kit.ImageKit'

const MAX_PHOTOS = 8
const MAX_PHOTO_BYTES = 18 * 1024 * 1024
const MAX_READ_BYTES = 384 * 1024
const PHOTO_IDLE_MS = 5 * 60 * 1000

interface PhotoItem {
  handle: string
  mime: string
  byteLength: number
}

interface PickedPhoto {
  uri: string
  file?: fileIo.File
  length: number
  timer: number
}

export class PhotoLibrary {
  private readonly photos = new Map<string, PickedPhoto>()
  private readonly base64 = new util.Base64Helper()
  private nextHandle = 0
  private generation = 0
  private picking = false

  async pick(limit: number): Promise<string> {
    if (this.picking || !Number.isInteger(limit) || limit < 1 || limit > MAX_PHOTOS - this.photos.size) {
      throw new Error('Photo picker is busy')
    }
    this.picking = true
    const generation = this.generation
    try {
      const options = new photoAccessHelper.PhotoSelectOptions()
      options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE
      options.maxSelectNumber = limit
      options.isPhotoTakingSupported = false
      const result = await new photoAccessHelper.PhotoViewPicker().select(options)
      if (generation !== this.generation) {
        return '[]'
      }
      if (result.photoUris.length > limit) {
        throw new Error('Photo selection exceeds the requested limit')
      }
      return JSON.stringify(result.photoUris.map((uri) => {
        const handle = `photo-${++this.nextHandle}`
        const photo: PickedPhoto = { uri, length: 0, timer: 0 }
        this.touch(handle, photo)
        this.photos.set(handle, photo)
        return handle
      }))
    } finally {
      this.picking = false
    }
  }

  read(handle: string, offset: number, length: number): string {
    const photo = this.photos.get(handle)
    const file = photo?.file
    if (photo === undefined || file === undefined || !Number.isInteger(offset) || !Number.isInteger(length) ||
      offset < 0 || length < 1 || length > MAX_READ_BYTES || offset + length > photo.length) {
      throw new Error('Invalid photo read')
    }
    const buffer = new ArrayBuffer(length)
    this.touch(handle, photo)
    fileIo.lseek(file.fd, offset)
    const size = fileIo.readSync(file.fd, buffer, { length })
    if (size !== length) {
      throw new Error('Incomplete photo read')
    }
    return this.base64.encodeToStringSync(new Uint8Array(buffer))
  }

  release(handle: string): void {
    const photo = this.photos.get(handle)
    if (photo !== undefined) {
      this.photos.delete(handle)
      clearTimeout(photo.timer)
      if (photo.file !== undefined) {
        closePhoto(photo.file)
      }
    }
  }

  reset(): void {
    this.generation += 1
    this.photos.forEach((_photo, handle) => this.release(handle))
  }

  private touch(handle: string, photo: PickedPhoto): void {
    clearTimeout(photo.timer)
    photo.timer = setTimeout(() => this.release(handle), PHOTO_IDLE_MS)
  }

  // PhotoViewPicker requires the caller to open selected URIs outside the picker callback.
  open(handle: string): string {
    const photo = this.photos.get(handle)
    if (photo === undefined || photo.file !== undefined) {
      throw new Error('Invalid photo handle')
    }
    let file: fileIo.File | undefined
    let source: image.ImageSource | undefined
    try {
      file = fileIo.openSync(photo.uri, fileIo.OpenMode.READ_ONLY)
      const byteLength = fileIo.statSync(file.fd).size
      if (byteLength > MAX_PHOTO_BYTES) {
        return 'tooLarge'
      }
      source = image.createImageSource(file.fd)
      const mime = source.getImageInfoSync().mimeType.toLowerCase()
      if (byteLength <= 0 || (mime !== 'image/jpeg' && mime !== 'image/png' &&
        mime !== 'image/webp' && mime !== 'image/gif')) {
        return 'unreadable'
      }
      photo.file = file
      photo.length = byteLength
      photo.uri = ''
      this.touch(handle, photo)
      file = undefined
      const item: PhotoItem = { handle, mime, byteLength }
      return JSON.stringify(item)
    } catch {
      return 'unreadable'
    } finally {
      source?.release().catch(() => {})
      if (file !== undefined) {
        closePhoto(file)
      }
    }
  }
}

function closePhoto(file: fileIo.File): void {
  try {
    fileIo.closeSync(file)
  } catch {}
}
