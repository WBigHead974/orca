import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Platform, RefreshControl, ScrollView, type ScrollViewProps } from 'react-native'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { PullRefreshIndicator, type PullRefreshIndicatorInstance } from './PullRefreshIndicator'
import { listenForPullToRefresh } from './pull-to-refresh-gesture'

type Props = Omit<ScrollViewProps, 'refreshControl' | 'onRefresh'> & {
  onRefresh: () => Promise<void>
}

export function MobileRefreshScrollView({ onRefresh, ...props }: Props): React.JSX.Element {
  const colors = useMobileColors()
  const [refreshing, setRefreshing] = useState(false)
  const inFlight = useRef(false)
  const refresh = async () => {
    if (inFlight.current) {
      return
    }
    inFlight.current = true
    setRefreshing(true)
    try {
      await onRefresh()
    } finally {
      inFlight.current = false
      setRefreshing(false)
    }
  }

  if (Platform.OS === 'web') {
    return <WebRefreshScrollView {...props} onRefresh={refresh} refreshing={refreshing} />
  }
  return (
    <ScrollView
      {...props}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={colors.textSecondary}
          colors={[colors.textSecondary]}
        />
      }
    />
  )
}

function WebRefreshScrollView({
  onRefresh,
  refreshing,
  ...props
}: Props & { refreshing: boolean }): React.JSX.Element {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const indicator = useRef<PullRefreshIndicatorInstance>(null)
  const refresh = useEffectEvent(() => {
    void onRefresh().catch(() => undefined)
  })
  useEffect(() => {
    const node: unknown = scroll.current?.getScrollableNode()
    if (!(node instanceof HTMLElement) || refreshing) {
      return
    }
    return listenForPullToRefresh(node, {
      onPull: (distance, ready) => indicator.current?.follow(distance, ready),
      onRefresh: () => refresh()
    })
  }, [refreshing])

  return (
    <PullRefreshIndicator ref={indicator} refreshing={refreshing}>
      <ScrollView {...props} ref={scroll} />
    </PullRefreshIndicator>
  )
}
