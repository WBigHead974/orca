import { useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { useWindowDimensions } from 'react-native'
import { SafeAreaFrameContext, SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { harmonySafeAreaSource } from './harmony-safe-area-provider'

export function HarmonySafeAreaProvider({ children }: { children: ReactNode }) {
  const insets = useSyncExternalStore(harmonySafeAreaSource.subscribe, harmonySafeAreaSource.read)
  const { width, height } = useWindowDimensions()
  const frame = useMemo(() => ({ x: 0, y: 0, width, height }), [width, height])
  return (
    <SafeAreaFrameContext.Provider value={frame}>
      <SafeAreaInsetsContext.Provider value={insets}>{children}</SafeAreaInsetsContext.Provider>
    </SafeAreaFrameContext.Provider>
  )
}
