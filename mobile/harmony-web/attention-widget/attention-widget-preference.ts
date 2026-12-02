import { useSyncExternalStore } from 'react'

const KEY = 'orca:harmony:attention-widget-names'
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAttentionWidgetNames(): boolean {
  return useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) === '1')
}

export function setAttentionWidgetNames(show: boolean): void {
  localStorage.setItem(KEY, show ? '1' : '0')
  listeners.forEach((listener) => listener())
}
