import { common } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'
import { scanBarcode, scanCore } from '@kit.ScanKit'

const SCAN_CANCELLED = 1000500002

export async function scanPairingCode(context: common.UIAbilityContext): Promise<string | undefined> {
  try {
    const result = await scanBarcode.startScanForResult(context, {
      scanTypes: [scanCore.ScanType.QR_CODE],
      enableMultiMode: false,
      enableAlbum: false
    })
    return result.originalValue
  } catch (error) {
    if ((error as BusinessError).code === SCAN_CANCELLED) {
      return undefined
    }
    throw new Error('Could not scan pairing code')
  }
}
