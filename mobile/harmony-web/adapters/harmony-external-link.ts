import {
  BRIDGE_MAX_EXTERNAL_LINK_CHARS,
  readBridgeExternalLinkUrl
} from '../../src/mobile-web-shell/bridge/protocol/bridge-caps'
import { requestHarmonyNative } from '../native-request'

// The shell validates and opens on the phone; only schemes the externalLink notify allows get through.
export function canOpenExternalLink(url: string): boolean {
  return readBridgeExternalLinkUrl(url, BRIDGE_MAX_EXTERNAL_LINK_CHARS) !== null
}

// False when the shell refused the URL or no app took it.
export async function openExternalLink(url: string): Promise<boolean> {
  const target = readBridgeExternalLinkUrl(url, BRIDGE_MAX_EXTERNAL_LINK_CHARS)
  if (target === null) {
    return false
  }
  return requestHarmonyNative('openLink', target).then(
    () => true,
    () => false
  )
}
