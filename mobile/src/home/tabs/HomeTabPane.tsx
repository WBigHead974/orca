import type { ReactNode } from 'react'
import { View } from 'react-native'
import { AgentSpinnerActiveContext } from '../../agents/presentation/agent-spinner-visibility'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'

export function HomeTabPane(props: {
  visible: boolean
  spinnerActive: boolean
  children: ReactNode
}) {
  const styles = useThemedStyles(stylesSheet)
  return (
    <View style={props.visible ? styles.fill : styles.hidden}>
      <AgentSpinnerActiveContext value={props.spinnerActive}>
        {props.children}
      </AgentSpinnerActiveContext>
    </View>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  fill: { flex: 1 },
  hidden: { display: 'none' }
}))
