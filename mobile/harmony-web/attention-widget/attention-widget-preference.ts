import { useSyncExternalStore } from 'react'
import { requestHarmonyNative } from '../native-request'

const KEY = 'orca:harmony:attention-widget-names'
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAttentionWidgetNames(): boolean {
  return useSyncExternalStore(subscribe, getAttentionWidgetNames)
}

export function getAttentionWidgetNames(): boolean {
  return localStorage.getItem(KEY) === '1'
}

export function scrubAttentionWidgetNames(): void {
  void requestHarmonyNative('syncAttentionWidget', '').catch(() => undefined)
}

export function setAttentionWidgetNames(show: boolean): void {
  localStorage.setItem(KEY, show ? '1' : '0')
  if (!show) {
    scrubAttentionWidgetNames()
  }
  listeners.forEach((listener) => listener())
}
