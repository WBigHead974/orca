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

interface OpenPhoto {
  file: fileIo.File
  length: number
  timer: number
}

interface PhotoSelection {
  items: PhotoItem[]
  unreadable: number
  tooLarge: number
}

export class PhotoLibrary {
  private readonly open = new Map<string, OpenPhoto>()
  private readonly base64 = new util.Base64Helper()
  private nextHandle = 0
  private generation = 0
  private picking = false

  async pick(limit: number): Promise<string> {
    if (this.picking || !Number.isInteger(limit) || limit < 1 || limit > MAX_PHOTOS - this.open.size) {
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
      const selection: PhotoSelection = { items: [], unreadable: 0, tooLarge: 0 }
      if (generation !== this.generation) {
        return JSON.stringify(selection)
      }
      if (result.photoUris.length > limit) {
        throw new Error('Photo selection exceeds the requested limit')
      }
      for (const uri of result.photoUris) {
        this.add(uri, selection)
      }
      return JSON.stringify(selection)
    } finally {
      this.picking = false
    }
  }

  read(handle: string, offset: number, length: number): string {
    const photo = this.open.get(handle)
    if (photo === undefined || !Number.isInteger(offset) || !Number.isInteger(length) ||
      offset < 0 || length < 1 || length > MAX_READ_BYTES || offset + length > photo.length) {
      throw new Error('Invalid photo read')
    }
    const buffer = new ArrayBuffer(length)
    this.touch(handle, photo)
    fileIo.lseek(photo.file.fd, offset)
    const size = fileIo.readSync(photo.file.fd, buffer, { length })
    if (size !== length) {
      throw new Error('Incomplete photo read')
    }
    return this.base64.encodeToStringSync(new Uint8Array(buffer))
  }

  release(handle: string): void {
    const photo = this.open.get(handle)
    if (photo !== undefined) {
      this.open.delete(handle)
      clearTimeout(photo.timer)
      closePhoto(photo.file)
    }
  }

  reset(): void {
    this.generation += 1
    this.open.forEach((_photo, handle) => this.release(handle))
  }

  private touch(handle: string, photo: OpenPhoto): void {
    clearTimeout(photo.timer)
    photo.timer = setTimeout(() => this.release(handle), PHOTO_IDLE_MS)
  }

  private add(uri: string, selection: PhotoSelection): void {
    let file: fileIo.File | undefined
    let source: image.ImageSource | undefined
    try {
      file = fileIo.openSync(uri, fileIo.OpenMode.READ_ONLY)
      const byteLength = fileIo.statSync(file.fd).size
      if (byteLength > MAX_PHOTO_BYTES) {
        selection.tooLarge += 1
        return
      }
      source = image.createImageSource(file.fd)
      const mime = source.getImageInfoSync().mimeType.toLowerCase()
      if (byteLength <= 0 || (mime !== 'image/jpeg' && mime !== 'image/png' &&
        mime !== 'image/webp' && mime !== 'image/gif')) {
        selection.unreadable += 1
        return
      }
      const handle = `photo-${++this.nextHandle}`
      const photo: OpenPhoto = { file, length: byteLength, timer: 0 }
      this.touch(handle, photo)
      this.open.set(handle, photo)
      selection.items.push({ handle, mime, byteLength })
      file = undefined
    } catch {
      selection.unreadable += 1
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
