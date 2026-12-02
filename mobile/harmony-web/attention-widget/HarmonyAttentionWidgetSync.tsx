import { useEffect, useState } from 'react'
import type { MobileHomeData } from '../../src/home/use-mobile-home-data'
import { useDocumentVisible } from './use-document-visible'
import { requestHarmonyNative } from '../native-request'
import { attentionSnapshot } from './attention-snapshot'
import {
  getAttentionWidgetNames,
  scrubAttentionWidgetNames,
  useAttentionWidgetNames
} from './attention-widget-preference'

const REFRESH_MS = 60_000

export function HarmonyAttentionWidgetSync({ data }: { data: MobileHomeData }) {
  const visible = useDocumentVisible()
  const showNames = useAttentionWidgetNames()
  const [installed, setInstalled] = useState(false)
  const { refreshAgents } = data
  const payload = installed && visible ? JSON.stringify(attentionSnapshot(data, showNames)) : null

  useEffect(() => {
    if (visible && !getAttentionWidgetNames()) {
      scrubAttentionWidgetNames()
    }
  }, [visible])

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
    if (payload !== null && showNames === getAttentionWidgetNames()) {
      void requestHarmonyNative('syncAttentionWidget', payload).catch(() => undefined)
    }
  }, [payload, showNames])

  return null
}
