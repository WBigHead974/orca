import { useSyncExternalStore } from 'react'

let errorCode: number | null = null
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setAgentLiveViewError(code: number | null): void {
  if (errorCode !== code) {
    errorCode = code
    listeners.forEach((listener) => listener())
  }
}

export function useAgentLiveViewError(): number | null {
  return useSyncExternalStore(subscribe, () => errorCode)
}
