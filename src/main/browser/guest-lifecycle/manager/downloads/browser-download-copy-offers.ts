import { randomUUID } from 'node:crypto'
import { constants, type Stats } from 'node:fs'
import { lstat, open, type FileHandle } from 'node:fs/promises'
import { BrowserError } from '../../../browser-error'
import { LOCAL_READ_OPEN_FLAGS } from '../../../../filesystem/local-file-io/local-regular-file-read'

// The desktop's toast offers the copy for 10 s, longer while hovered or hidden; it drops the
// button before this runs out.
const OFFER_UNCLAIMED_MS = 2 * 60_000
// Past this a download gets no offer: hours over a slow link.
export const BROWSER_DOWNLOAD_COPY_MAX_BYTES = 4 * 1024 * 1024 * 1024
// Bound open files even if a page keeps downloading without claiming any copies.
const MAX_OFFERS = 64

type SavedFileIdentity = Pick<Stats, 'dev' | 'ino' | 'size' | 'mtimeMs'>

/** A finished download this host saved, which one paired device may copy once. */
type CopyOffer = {
  pairedDeviceId: string
  savePath: string
  handle: FileHandle
  identity: SavedFileIdentity
  expiry: NodeJS.Timeout
}

const offers = new Map<string, CopyOffer>()

/**
 * Offers the device that heard the download finish a one-time copy of the file this host saved.
 * Null when it is not a regular file here or is past the size cap.
 */
export async function offerBrowserDownloadCopy(
  pairedDeviceId: string,
  savePath: string
): Promise<string | null> {
  const stats = await lstat(savePath).catch(() => null)
  if (!stats?.isFile() || stats.size > BROWSER_DOWNLOAD_COPY_MAX_BYTES) {
    return null
  }
  // Keep the original file open so its inode cannot be reused while the offer is pending.
  const handle = await open(savePath, LOCAL_READ_OPEN_FLAGS | (constants.O_NOFOLLOW ?? 0)).catch(
    () => null
  )
  if (!handle) {
    return null
  }
  const identity = { dev: stats.dev, ino: stats.ino, size: stats.size, mtimeMs: stats.mtimeMs }
  const opened = await handle.stat().catch(() => null)
  if (!opened || !matchesSavedFile(opened, identity)) {
    await closeOfferHandle(handle)
    return null
  }
  const copyId = randomUUID()
  offers.set(copyId, {
    pairedDeviceId,
    savePath,
    handle,
    identity,
    expiry: expireOffer(copyId)
  })
  for (const oldestId of offers.keys()) {
    if (offers.size <= MAX_OFFERS) {
      break
    }
    forgetOffer(oldestId)
  }
  return copyId
}

/** The saved file, opened for the device it was offered to; the offer is spent either way. */
export async function claimBrowserDownloadCopy(
  pairedDeviceId: string | undefined,
  copyId: string
): Promise<{ handle: FileHandle; size: number; mtimeMs: number }> {
  const offer = offers.get(copyId)
  if (!offer || offer.pairedDeviceId !== pairedDeviceId) {
    throw new BrowserError(
      'browser_error',
      'This download is no longer available to copy. Download it again.'
    )
  }
  // One-time: a second stream or a replay can't take the file too.
  offers.delete(copyId)
  clearTimeout(offer.expiry)
  const { handle, identity } = offer
  try {
    const stats = await lstat(offer.savePath).catch(() => {
      throw new BrowserError('browser_error', 'The download could not be read on the server.')
    })
    if (!matchesSavedFile(stats, identity)) {
      throw new BrowserError(
        'browser_error',
        'The download changed on the server after it was saved. Download it again.'
      )
    }
    return { handle, size: identity.size, mtimeMs: identity.mtimeMs }
  } catch (error) {
    await closeOfferHandle(handle)
    throw error
  }
}

/** The device won't copy it (cancelled, failed, or its toast closed). */
export function releaseBrowserDownloadCopy(
  pairedDeviceId: string | undefined,
  params: { copyId: string }
): { released: boolean } {
  if (offers.get(params.copyId)?.pairedDeviceId !== pairedDeviceId) {
    return { released: false }
  }
  forgetOffer(params.copyId)
  return { released: true }
}

function expireOffer(copyId: string): NodeJS.Timeout {
  return setTimeout(() => forgetOffer(copyId), OFFER_UNCLAIMED_MS).unref()
}

function forgetOffer(copyId: string): void {
  const offer = offers.get(copyId)
  if (offer) {
    clearTimeout(offer.expiry)
    offers.delete(copyId)
    void closeOfferHandle(offer.handle)
  }
}

function matchesSavedFile(stats: Stats, identity: SavedFileIdentity): boolean {
  return (
    stats.isFile() &&
    stats.dev === identity.dev &&
    stats.ino === identity.ino &&
    stats.size === identity.size &&
    stats.mtimeMs === identity.mtimeMs
  )
}

function closeOfferHandle(handle: FileHandle): Promise<void> {
  return handle.close().catch(() => {})
}
