import { useSyncExternalStore } from 'react'
import { requestHarmonyNative } from '../native-request'
import type { HarmonyRouter } from '../router/harmony-router'

export const ATTENTION_HOME = '/?attention=1'

type AttentionLaunch = { target: string; openedAt: number }
let launch: AttentionLaunch | null = null
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAttentionLaunch() {
  return useSyncExternalStore(subscribe, () => launch)
}

export function consumeAttentionTarget(candidate: AttentionLaunch): boolean {
  if (launch !== candidate || !candidate.target) {
    return false
  }
  launch = { ...candidate, target: '' }
  listeners.forEach((listener) => listener())
  return true
}

export function installAttentionLaunch(router: HarmonyRouter): void {
  const takeLaunch = () => {
    void requestHarmonyNative('takeAttentionLaunch')
      .then((target) => {
        if (target === null) {
          return
        }
        launch = { target, openedAt: Date.now() }
        router.replace(ATTENTION_HOME)
        listeners.forEach((listener) => listener())
      })
      .catch(() => undefined)
  }
  window.orcaHarmonyAttentionLaunch = takeLaunch
  takeLaunch()
}
