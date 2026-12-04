import { PAIRING_INPUT_MAX_CHARACTERS } from '../../../src/shared/remote-runtime/pairing/mobile-pairing-protocol-limits'
import { TextInputModal } from '../components/sheets/TextInputModal'
import { useMobileTranslation } from '../i18n/use-mobile-translation'

export function PairingCodeInputModal(props: {
  visible: boolean
  onSubmit: (code: string) => void
  onCancel: () => void
}) {
  const t = useMobileTranslation()
  return (
    <TextInputModal
      {...props}
      title={t('app.pairScan.pasteCodeTitle', 'Paste pairing code')}
      message={t(
        'app.pairScan.pasteCodeMessage',
        'Copy the code shown under the QR on your computer.'
      )}
      placeholder={t('app.pairScan.pasteCodePlaceholder', 'orca://pair?code=... or paste the code')}
      submitLabel={t('common.confirm', 'Confirm')}
      maxLength={PAIRING_INPUT_MAX_CHARACTERS}
      secureTextEntry
    />
  )
}
