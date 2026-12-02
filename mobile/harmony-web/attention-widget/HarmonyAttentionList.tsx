import { useEffect, useState } from 'react'
import {
  MobileAgentListRows,
  type AgentListRowHandlers
} from '../../src/agents/MobileAgentListRows'
import { ListRow } from '../../src/components/list/ListGroup'
import type { MobileHomeData } from '../../src/home/use-mobile-home-data'
import { useMobileTranslation } from '../../src/i18n/use-mobile-translation'
import {
  SettingsNote,
  SettingsScreen,
  SettingsSection
} from '../../src/settings/settings-screen-frame'
import { attentionHostSyncAt, attentionSnapshot, attentionTarget } from './attention-snapshot'
import { consumeAttentionTarget, useAttentionLaunch } from './attention-launch'

const OPEN_TIMEOUT_MS = 8_000

type Props = {
  data: MobileHomeData
  handlers: AgentListRowHandlers
  active: boolean
}

export function HarmonyAttentionList(props: Props) {
  const launch = useAttentionLaunch()
  return <AttentionList key={launch?.openedAt} {...props} launch={launch} />
}

function AttentionList({
  data,
  handlers,
  active,
  launch
}: Props & { launch: ReturnType<typeof useAttentionLaunch> }) {
  const t = useMobileTranslation()
  const [timedOut, setTimedOut] = useState(false)
  const { refreshAgents, router } = data
  const snapshot = attentionSnapshot(data, false)
  const rows = data.agentsNeedingYou.filter(
    (row) => attentionHostSyncAt(data, row.hostId) !== undefined
  )
  const catalogRefreshed =
    snapshot.state === 'synced' && snapshot.syncedAt >= (launch?.openedAt ?? 0)
  const target = rows.find((row) => {
    const at = attentionHostSyncAt(data, row.hostId)
    return (
      launch?.target &&
      at !== undefined &&
      at >= launch.openedAt &&
      attentionTarget(row) === launch.target
    )
  })
  const missing = timedOut || (!target && (catalogRefreshed || snapshot.state === 'unpaired'))
  const pending = Boolean(launch?.target) && !missing
  const unavailable = Boolean(launch?.target) && missing

  useEffect(() => {
    if (active) {
      void refreshAgents()
    }
  }, [active, launch?.openedAt, refreshAgents])

  useEffect(() => {
    if (active && pending && target && launch && consumeAttentionTarget(launch)) {
      handlers.onOpen(target)
    }
  }, [active, handlers, launch, pending, target])

  useEffect(() => {
    if (launch?.target && active) {
      const timer = setTimeout(() => setTimedOut(true), OPEN_TIMEOUT_MS)
      return () => clearTimeout(timer)
    }
  }, [active, launch?.target])

  return (
    <SettingsScreen
      title={t('harmony.attentionWidget.title', 'Needs you')}
      onBack={() => router.replace('/')}
    >
      {pending && (
        <SettingsNote>
          {t('harmony.attentionWidget.checking', 'Checking the session…')}
        </SettingsNote>
      )}
      {unavailable && (
        <SettingsNote>
          {t(
            'harmony.attentionWidget.sessionUnavailable',
            'This session is unavailable or no longer needs you.'
          )}
        </SettingsNote>
      )}
      {snapshot.state === 'unpaired' ? (
        <SettingsSection first>
          <ListRow
            title={t('harmony.attentionWidget.pair', 'Pair a computer')}
            onPress={() => router.push('/pair-scan')}
          />
        </SettingsSection>
      ) : (
        <>
          {snapshot.state === 'unknown' && (
            <SettingsSection first>
              <ListRow
                title={t('harmony.attentionWidget.refresh', 'Refresh status')}
                onPress={() => void refreshAgents()}
              />
            </SettingsSection>
          )}
          {rows.length > 0 ? (
            <MobileAgentListRows
              rows={rows}
              handlers={handlers}
              hosts={data.sortedHosts}
              now={data.agentList.now}
              nameDesktop={data.sortedHosts.length > 1}
              footer="workspace"
            />
          ) : snapshot.state === 'synced' ? (
            <SettingsNote>
              {t('harmony.attentionWidget.empty', 'No sessions need you.')}
            </SettingsNote>
          ) : null}
        </>
      )}
    </SettingsScreen>
  )
}
