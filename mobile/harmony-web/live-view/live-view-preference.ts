import { useSyncExternalStore } from 'react'

const KEY = 'orca:harmony:agent-live-view'
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function read(): boolean {
  return localStorage.getItem(KEY) === '1'
}

export function setAgentLiveViewEnabled(enabled: boolean): void {
  localStorage.setItem(KEY, enabled ? '1' : '0')
  listeners.forEach((listener) => listener())
}

export function useAgentLiveViewEnabled(): boolean {
  return useSyncExternalStore(subscribe, read)
}
