import { requestHarmonyNative } from '../native-request'

export type ClipboardWriter = { writeText: (value: string) => Promise<void> }

export type ClipboardContents = { text: boolean; image: boolean }

// Keep the shape independent of Expo so page callers do not import a native package.
export type ClipboardImage = { data: string; size: { width: number; height: number } }

// Only an empty clipboard returns null; refusals reject so callers can distinguish failure from absence.
export type ClipboardReader = {
  readText: () => Promise<string>
  readImage: () => Promise<ClipboardImage | null>
  contents: () => Promise<ClipboardContents>
}

export async function writeHarmonyClipboardText(value: string): Promise<void> {
  await requestHarmonyNative('copyText', value)
}

export async function readHarmonyClipboardText(): Promise<string> {
  return (await requestHarmonyNative('readText')) ?? ''
}

const writer: ClipboardWriter = { writeText: writeHarmonyClipboardText }

const reader: ClipboardReader = {
  readText: readHarmonyClipboardText,
  readImage: async () => null,
  // HarmonyOS serves text only; the system edit menu owns image paste.
  contents: async () => ({ text: true, image: false })
}

export function useClipboardWriter(): ClipboardWriter {
  return writer
}

export function useClipboardReader(): ClipboardReader {
  return reader
}
