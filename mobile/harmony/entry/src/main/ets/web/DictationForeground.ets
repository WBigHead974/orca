let onBackground: (() => void) | undefined

export function listenForDictationBackground(listener: () => void): () => void {
  onBackground = listener
  return () => {
    if (onBackground === listener) {
      onBackground = undefined
    }
  }
}

export function interruptBackgroundDictation(): void {
  onBackground?.()
}
