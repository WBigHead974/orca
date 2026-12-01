import { useEffect, useSyncExternalStore } from 'react'
import type { MobileHomeData } from '../../src/home/use-mobile-home-data'
import { useMobileTranslation } from '../../src/i18n/use-mobile-translation'
import { requestHarmonyNative } from '../native-request'
import { liveAgentCounts } from './live-agent-counts'
import { setAgentLiveViewError } from './live-view-status'

function subscribeVisibility(listener: () => void): () => void {
  document.addEventListener('visibilitychange', listener)
  return () => document.removeEventListener('visibilitychange', listener)
}

function isVisible(): boolean {
  return document.visibilityState === 'visible'
}

export function HarmonyAgentLiveView({
  data,
  enabled
}: {
  data: MobileHomeData
  enabled: boolean
}) {
  const t = useMobileTranslation()
  const visible = useSyncExternalStore(subscribeVisibility, isVisible)
  const { running, needsAttention } = liveAgentCounts(data.activeAgents)
  const hasActivity = running + needsAttention > 0
  const title = t('harmony.liveView.agentsTitle', 'Orca agents')
  const capsule =
    needsAttention > 0
      ? t('harmony.liveView.needsAttention', 'Needs you: {{total}}', { total: needsAttention })
      : t('harmony.liveView.running', 'Running: {{total}}', { total: running })
  const detail = t('harmony.liveView.summary', '{{running}} running · {{attention}} need you', {
    running,
    attention: needsAttention
  })
  const paused = t('harmony.liveView.paused', 'Updates paused')
  const payload =
    !enabled || (visible && !hasActivity)
      ? ''
      : JSON.stringify({
          title,
          capsule: visible ? capsule : paused,
          detail: visible ? detail : paused,
          canStart: visible
        })

  useEffect(() => {
    if (!data.hostCatalogLoaded && enabled) {
      return
    }
    let current = true
    void requestHarmonyNative('syncAgentLiveView', payload).then(
      (code) => {
        if (current && (enabled || code === '0')) {
          setAgentLiveViewError(code !== null && code !== '0' ? Number(code) : null)
        }
      },
      () => {
        if (current && enabled) {
          setAgentLiveViewError(-1)
        }
      }
    )
    return () => {
      current = false
    }
  }, [data.hostCatalogLoaded, enabled, payload])
  return null
}
