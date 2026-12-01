import { useEffect, useState } from 'react'
import type { MobileHomeData } from '../../src/home/use-mobile-home-data'
import { useDocumentVisible } from '../live-view/use-document-visible'
import { requestHarmonyNative } from '../native-request'
import { attentionSnapshot } from './attention-snapshot'
import { useAttentionWidgetNames } from './attention-widget-preference'

const REFRESH_MS = 60_000

export function HarmonyAttentionWidgetSync({ data }: { data: MobileHomeData }) {
  const visible = useDocumentVisible()
  const showNames = useAttentionWidgetNames()
  const [installed, setInstalled] = useState(false)
  const { refreshAgents } = data
  const payload = installed && visible ? JSON.stringify(attentionSnapshot(data, showNames)) : null

  useEffect(() => {
    if (!visible) {
      return
    }
    let current = true
    const check = () => {
      void requestHarmonyNative('hasAttentionWidgets')
        .then((value) => {
          if (current) {
            setInstalled(value === 'true')
            if (value === 'true') {
              void refreshAgents()
            }
          }
        })
        .catch(() => undefined)
    }
    check()
    const timer = setInterval(check, REFRESH_MS)
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [visible, refreshAgents])

  useEffect(() => {
    if (payload !== null) {
      void requestHarmonyNative('syncAttentionWidget', payload).catch(() => undefined)
    }
  }, [payload])

  return null
}
