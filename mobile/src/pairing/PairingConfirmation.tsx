import { Laptop } from 'lucide-react-native'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { MobileStateView } from '../components/feedback/MobileStateView'
import { SheetPrimaryButton } from '../components/sheets/SheetPrimaryButton'
import { SheetSecondaryButton } from '../components/sheets/SheetSecondaryButton'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { spacing } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'

export function PairingConfirmation({
  serverName,
  onConfirm,
  onCancel
}: {
  serverName?: string | null
  onConfirm: () => void
  onCancel: () => void
}) {
  const styles = useThemedStyles(stylesSheet)
  const insets = useSafeAreaInsets()
  const t = useMobileTranslation()
  return (
    <>
      <MobileStateView
        icon={Laptop}
        title={
          serverName
            ? t('app.pairConfirm.pairNamedServer', 'Pair with {{server}}?', { server: serverName })
            : t('app.pairConfirm.pairThisComputer', 'Pair with this computer?')
        }
        message={t('app.pairConfirm.onlyYourOwn', 'Only pair with a computer you trust.')}
      />
      <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
        <SheetPrimaryButton label={t('app.pairConfirm.pairButton', 'Pair')} onPress={onConfirm} />
        <SheetSecondaryButton label={t('common.cancel', 'Cancel')} onPress={onCancel} />
      </View>
    </>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  foot: { gap: spacing.sm, paddingHorizontal: spacing.lg }
}))
