import { CameraOff, ChevronLeft, CircleAlert, ScanQrCode } from 'lucide-react-native'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { PairingOffer } from '../../../src/shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import { MobileStateView } from '../../src/components/feedback/MobileStateView'
import { NavBar } from '../../src/components/nav-bar/NavBar'
import { NavBarButton } from '../../src/components/nav-bar/NavBarButton'
import { useMobileTranslation } from '../../src/i18n/use-mobile-translation'
import { useBackClaim } from '../../src/navigation/use-back-claim'
import { PairingCodeInputModal } from '../../src/pairing/PairingCodeInputModal'
import { PairingConfirmation } from '../../src/pairing/PairingConfirmation'
import { resolvePairConfirmRouteState } from '../../src/pairing/pair-confirm-state'
import { resolvePairingPeerIdentity } from '../../src/pairing/pairing-peer-identity'
import { decodePairingUrl } from '../../src/pairing/pairing'
import { getPairingScanErrorMessage } from '../../src/pairing/pairing-scan-error-message'
import {
  PAIRING_SUCCESS_HOLD_MS,
  PairingProgress,
  waitForBeat
} from '../../src/pairing/pairing-visuals'
import {
  handOffPastedPairingCode,
  takePastedPairingCode
} from '../../src/pairing/pasted-pairing-code'
import { pairScanStylesSheet } from '../../src/pair-scan-styles'
import { triggerSuccess } from '../../src/platform/haptics/haptics'
import { useThemedStyles } from '../../src/theme/themed-styles'
import { requestHarmonyNative } from '../native-request'
import { connectHarmonyHost, harmonyConnectionErrorMessage } from '../runtime'
import { useRouter } from './harmony-router'

export { isHarmonyPairingScreen } from './harmony-route'

type PairingState =
  | { kind: 'choose' | 'scanning' | 'connecting' | 'paired' }
  | { kind: 'confirm'; offer: PairingOffer }
  | { kind: 'error' | 'camera-error'; message: string }

export function HarmonyPairingScreen({ pathname }: { pathname: string }) {
  const styles = useThemedStyles(pairScanStylesSheet)
  const t = useMobileTranslation()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const [routeId] = useState(() => router.getSnapshot().current.id)
  const [state, setState] = useState<PairingState>({ kind: 'choose' })
  const [pasteVisible, setPasteVisible] = useState(pathname === '/pair')
  const initialized = useRef(false)
  const working = useRef(false)

  const isCurrent = () => router.getSnapshot().current.id === routeId
  useBackClaim(() => isCurrent() && working.current)

  async function pair(offer: PairingOffer): Promise<void> {
    setState({ kind: 'connecting' })
    working.current = true
    try {
      await connectHarmonyHost(offer)
      if (isCurrent()) {
        setState({ kind: 'paired' })
        triggerSuccess()
        await waitForBeat(PAIRING_SUCCESS_HOLD_MS)
        if (isCurrent()) {
          router.popToHome()
        }
      }
    } catch (error) {
      if (isCurrent()) {
        setState({ kind: 'error', message: harmonyConnectionErrorMessage(error) })
      }
    } finally {
      working.current = false
    }
  }

  async function scan(): Promise<void> {
    if (working.current || !isCurrent()) {
      return
    }
    working.current = true
    setPasteVisible(false)
    setState({ kind: 'scanning' })
    let code: string | null
    try {
      code = await requestHarmonyNative('scanPairing')
    } catch {
      if (isCurrent()) {
        setState({
          kind: 'camera-error',
          message: t(
            'app.pairScan.allowCameraOrPaste',
            'Allow the camera to scan, or paste the code.'
          )
        })
      }
      return
    } finally {
      working.current = false
    }

    if (!isCurrent()) {
      return
    }
    if (code === null) {
      setState({ kind: 'choose' })
      return
    }
    const offer = decodePairingUrl(code)
    if (!offer) {
      setState({ kind: 'error', message: getPairingScanErrorMessage(code, t) })
      return
    }
    await pair(offer)
  }

  function goToConfirmation(code: string): void {
    handOffPastedPairingCode(code)
    router.replace('/pair-confirm')
  }

  const start = useEffectEvent(() => {
    if (initialized.current || !isCurrent()) {
      return
    }
    initialized.current = true
    const code = takePastedPairingCode()
    if (pathname === '/pair-confirm') {
      const confirmation = resolvePairConfirmRouteState(code ?? undefined, t)
      setState(
        confirmation.kind === 'ready'
          ? { kind: 'confirm', offer: confirmation.offer }
          : { kind: 'error', message: confirmation.errorMessage }
      )
    } else if (code !== null) {
      goToConfirmation(code)
    } else if (pathname === '/pair-scan') {
      void scan()
    }
  })

  useEffect(() => {
    start()
  }, [])

  const back = () => {
    if (!working.current && isCurrent()) {
      router.back()
    }
  }
  const busy = state.kind === 'scanning' || state.kind === 'connecting' || state.kind === 'paired'
  const pasteAction = {
    label: t('app.pairScan.pasteCode', 'Paste code'),
    onPress: () => {
      if (pathname === '/pair') {
        setPasteVisible(true)
      } else {
        router.replace('/pair')
      }
    }
  }
  const scanAction = {
    label: t('app.pairScan.scanCode', 'Scan code'),
    onPress: () => {
      if (pathname === '/pair-scan') {
        void scan()
      } else {
        router.replace('/pair-scan')
      }
    }
  }

  let body
  if (state.kind === 'connecting' || state.kind === 'paired') {
    body = (
      <View style={[styles.centered, { paddingBottom: insets.bottom }]}>
        <PairingProgress
          succeeded={state.kind === 'paired'}
          connectingLabel={t('app.pairScan.connecting', 'Connecting…')}
          labelStyle={styles.connectingText}
        />
      </View>
    )
  } else if (state.kind === 'confirm') {
    const { offer } = state
    body = (
      <PairingConfirmation
        peerIdentity={resolvePairingPeerIdentity(offer)}
        onConfirm={() => {
          if (!working.current && isCurrent()) {
            void pair(offer)
          }
        }}
        onCancel={back}
      />
    )
  } else {
    const cameraError = state.kind === 'camera-error'
    const failed = state.kind === 'error' || cameraError
    const scanning = state.kind === 'scanning'
    body = (
      <ScrollView contentContainerStyle={styles.scrollFill}>
        <MobileStateView
          icon={cameraError ? CameraOff : failed ? CircleAlert : ScanQrCode}
          loading={scanning}
          title={
            cameraError
              ? t('app.pairScan.cameraOff', 'Camera is off')
              : failed
                ? t('app.pairScan.couldNotPair', 'Couldn’t pair')
                : t('app.pairScan.scanCode', 'Scan code')
          }
          message={
            failed
              ? state.message
              : t('app.pairScan.pointAtCode', 'Point at the code in Orca on your computer')
          }
          action={scanning ? null : scanAction}
          secondaryAction={scanning ? null : pasteAction}
          bottomInset={insets.bottom}
        />
      </ScrollView>
    )
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <NavBar
        leading={
          <NavBarButton
            icon={ChevronLeft}
            accessibilityLabel={t('common.back', 'Back')}
            disabled={busy}
            onPress={back}
          />
        }
      />
      {body}
      <PairingCodeInputModal
        visible={pasteVisible}
        onSubmit={goToConfirmation}
        onCancel={() => setPasteVisible(false)}
      />
    </View>
  )
}
