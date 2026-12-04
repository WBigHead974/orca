import { mobileNativeChatScopeKey } from '../../conversation/mobile-native-chat-scope-key'
import {
  loadMobileNativeChatDrafts,
  saveMobileNativeChatDraft
} from './mobile-native-chat-draft-persistence'
import {
  readMobileNativeChatDraftEditGeneration,
  setMobileNativeChatDraftText
} from './mobile-native-chat-draft-store'

export async function persistMobileNativeChatLaunchDraft(
  hostId: string,
  worktreeId: string,
  tabId: string,
  text: string
): Promise<void> {
  const scope = mobileNativeChatScopeKey(hostId, worktreeId, tabId)
  if (
    !scope ||
    !(await loadMobileNativeChatDrafts(hostId, worktreeId)) ||
    readMobileNativeChatDraftEditGeneration(scope) !== 0
  ) {
    return
  }
  setMobileNativeChatDraftText(scope, text)
  // The workspace can open in a new document, so flush before navigating.
  saveMobileNativeChatDraft(scope, 'immediate')
  await loadMobileNativeChatDrafts(hostId, worktreeId)
}
