import { translate } from '../src/i18n/mobile-i18n'
import { isHarmonyLegacyPairingBlocked } from './adapters/harmony-legacy-migration'

const connectionErrorCopy = {
  phoneUpdate: () =>
    translate('harmony.connection.phoneUpdate', 'Update Orca on this phone to connect.'),
  hostUpdate: () =>
    translate('harmony.connection.hostUpdate', 'Update Orca on the paired host to connect.'),
  pairingRefused: () =>
    translate(
      'harmony.connection.pairingRefused',
      'Pairing was refused. Create a new mobile pairing link.'
    ),
  unreachable: () =>
    translate(
      'harmony.connection.unreachable',
      'Could not reach the Orca host. Check the address and network, then retry.'
    ),
  relayUnreachable: () =>
    translate(
      'harmony.connection.relayUnreachable',
      'Could not pair through Orca Relay. Check that Orca is running on the computer and show a new pairing code.'
    ),
  invalidLink: () =>
    translate('harmony.connection.invalidLink', 'Enter an Orca mobile pairing link.'),
  invalidDirectAddress: () =>
    translate(
      'harmony.connection.invalidDirectAddress',
      'Use a pairing link with a reachable direct address.'
    ),
  saveFailed: () =>
    translate('harmony.connection.saveFailed', 'Could not save the pairing on this device.'),
  readFailed: () => translate('harmony.connection.readFailed', 'Could not read the saved pairing.'),
  clearLegacyFailed: () =>
    translate('harmony.startup.clearLegacyFailed', 'Could not clear the saved pairing. Try again.')
}

export class HarmonyConnectionError extends Error {
  constructor(readonly reason: keyof typeof connectionErrorCopy) {
    super(reason)
  }
}

export function harmonyConnectionErrorMessage(cause: unknown): string {
  if (isHarmonyLegacyPairingBlocked(cause)) {
    return translate('harmony.startup.legacyBlocked', 'Could not import the saved pairing.')
  }
  return cause instanceof HarmonyConnectionError
    ? connectionErrorCopy[cause.reason]()
    : translate('harmony.connection.failed', 'Orca could not connect to the computer.')
}
