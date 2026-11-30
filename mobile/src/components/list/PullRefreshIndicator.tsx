import { ArrowDown, ArrowUp } from 'lucide-react-native'
import { useImperativeHandle, useState, type ReactNode, type Ref } from 'react'
import { Animated, StyleSheet, View } from 'react-native'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { radii, spacing } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { LoadingSpinner } from '../feedback/LoadingSpinner'

const ICON_SIZE = 16
const INDICATOR_SIZE = ICON_SIZE + 2 * spacing.sm
const INDICATOR_TRAVEL = INDICATOR_SIZE + spacing.sm

export type PullRefreshIndicatorInstance = {
  follow: (distance: number, ready: boolean) => void
}

export function PullRefreshIndicator({
  children,
  refreshing,
  ref
}: {
  children: ReactNode
  refreshing: boolean
  ref: Ref<PullRefreshIndicatorInstance>
}): React.JSX.Element {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const [offset] = useState(() => new Animated.Value(0))
  const [ready, setReady] = useState(false)
  useImperativeHandle(
    ref,
    () => ({
      follow(distance, nextReady) {
        offset.setValue(Math.min(INDICATOR_TRAVEL, distance / 2))
        setReady(nextReady)
      }
    }),
    [offset]
  )
  const Arrow = ready ? ArrowUp : ArrowDown
  return (
    <View style={styles.viewport}>
      {children}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.indicator,
          { transform: [{ translateY: refreshing ? INDICATOR_TRAVEL : offset }] }
        ]}
        accessibilityRole={refreshing ? 'progressbar' : undefined}
        accessibilityLabel={refreshing ? t('common.refresh', 'Refresh') : undefined}
      >
        {refreshing ? (
          <LoadingSpinner size={ICON_SIZE} color={colors.textSecondary} />
        ) : (
          <Arrow size={ICON_SIZE} color={colors.textSecondary} />
        )}
      </Animated.View>
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  viewport: { flex: 1, overflow: 'hidden' },
  indicator: {
    position: 'absolute',
    top: -INDICATOR_SIZE,
    alignSelf: 'center',
    width: INDICATOR_SIZE,
    height: INDICATOR_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgPanel
  }
}))
