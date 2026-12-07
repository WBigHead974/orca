import { Laptop } from 'lucide-react-native'
import { Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { MobileStateView } from '../components/feedback/MobileStateView'
import { SheetPrimaryButton } from '../components/sheets/SheetPrimaryButton'
import { SheetSecondaryButton } from '../components/sheets/SheetSecondaryButton'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { radii, spacing, typography } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import type { PairingPeerIdentity } from './pairing-peer-identity'

export function PairingConfirmation({
  serverName,
  peerIdentity,
  onConfirm,
  onCancel
}: {
  serverName?: string | null
  peerIdentity?: PairingPeerIdentity | null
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
      >
        {peerIdentity && (peerIdentity.endpointHost || peerIdentity.fingerprint) ? (
          <View style={styles.identityCard}>
            {peerIdentity.endpointHost ? (
              <View style={styles.identityRow}>
                <Text style={styles.identityLabel}>
                  {t('app.pairConfirm.addressLabel', 'Address')}
                </Text>
                <Text style={styles.identityValue} numberOfLines={1} ellipsizeMode="middle">
                  {peerIdentity.endpointHost}
                </Text>
              </View>
            ) : null}
            {peerIdentity.fingerprint ? (
              <View
                style={[
                  styles.identityRow,
                  peerIdentity.endpointHost ? styles.identityRowSeparated : null
                ]}
              >
                <Text style={styles.identityLabel}>
                  {t('app.pairConfirm.keyFingerprintLabel', 'Key fingerprint')}
                </Text>
                <Text style={styles.identityValue} selectable>
                  {peerIdentity.fingerprint}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </MobileStateView>
      <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
        <SheetPrimaryButton label={t('app.pairConfirm.pairButton', 'Pair')} onPress={onConfirm} />
        <SheetSecondaryButton label={t('common.cancel', 'Cancel')} onPress={onCancel} />
      </View>
    </>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  foot: { gap: spacing.sm, paddingHorizontal: spacing.lg },
  identityCard: {
    backgroundColor: colors.bgPanel,
    borderColor: colors.borderSubtle,
    borderRadius: radii.control,
    borderWidth: 1,
    overflow: 'hidden'
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  identityRowSeparated: {
    borderTopColor: colors.separator,
    borderTopWidth: 1
  },
  identityLabel: {
    color: colors.textSecondary,
    fontSize: typography.metaSize
  },
  identityValue: {
    color: colors.textPrimary,
    flexShrink: 1,
    fontFamily: typography.monoFamily,
    fontSize: typography.metaSize,
    textAlign: 'right'
  }
}))
