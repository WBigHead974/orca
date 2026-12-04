import { useCallback, useEffect } from 'react'
import { useMobileTranslation } from '../../src/i18n/use-mobile-translation'
import { firstParam } from '../../src/navigation/route-param-reader'
import { NewWorkspaceHostPicker } from '../../src/new-workspace/NewWorkspaceHostPicker'
import {
  newWorkspaceHostHref,
  readOfferedHostIds
} from '../../src/new-workspace/new-workspace-overlay-route'
import { Alert } from '../adapters/harmony-alert-host'
import { useLocalSearchParams, useRouter } from './harmony-router'

export function HarmonyWorkspaceHostPicker() {
  const t = useMobileTranslation()
  const router = useRouter()
  const params = useLocalSearchParams<{ hostIds?: string | string[] }>()
  const offered = readOfferedHostIds(firstParam(params.hostIds))
  const onlyHost = offered.length === 1 ? offered[0] : undefined
  const onUnavailable = useCallback(
    (reason: 'empty' | 'failed') => {
      router.back()
      Alert.alert(
        reason === 'empty'
          ? t('harmony.shell.noPairedComputers', 'No paired computers are available.')
          : t('harmony.shell.loadComputersFailed', 'Could not load paired computers.')
      )
    },
    [router, t]
  )
  const onPick = useCallback(
    (hostId: string) => {
      if (!router.replace(newWorkspaceHostHref(hostId))) {
        router.back()
        Alert.alert(t('harmony.workspace.openFailed', 'Workspaces could not open. Try again.'))
      }
    },
    [router, t]
  )
  useEffect(() => {
    if (onlyHost !== undefined) {
      onPick(onlyHost)
    }
  }, [onPick, onlyHost])
  return onlyHost === undefined ? (
    <NewWorkspaceHostPicker
      hostIds={offered.length > 0 ? offered : undefined}
      onPick={onPick}
      onUnavailable={onUnavailable}
      selectOnlyHost
    />
  ) : null
}
