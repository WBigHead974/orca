import { Want } from '@kit.AbilityKit'
import { ATTENTION_HOME_TARGET, ATTENTION_TARGET } from './AttentionSnapshot'

interface AttentionWant {
  orcaAttention?: string
}

let pending: string | undefined
let listener: (() => void) | undefined

export function receiveAttentionWant(want: Want): void {
  const params = want.parameters?.params
  if (typeof params !== 'string' || params.length > 256) {
    return
  }
  try {
    const target = (JSON.parse(params) as AttentionWant).orcaAttention
    if (typeof target === 'string' && (target === ATTENTION_HOME_TARGET || ATTENTION_TARGET.test(target))) {
      pending = target === ATTENTION_HOME_TARGET ? '' : target
      listener?.()
    }
  } catch {}
}

export function takeAttentionLaunch(): string | undefined {
  const target = pending
  pending = undefined
  return target
}

export function listenForAttentionLaunch(next: () => void): () => void {
  listener = next
  return () => {
    if (listener === next) {
      listener = undefined
    }
  }
}
