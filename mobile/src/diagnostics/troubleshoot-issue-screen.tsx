import { useEffect, useState } from 'react'
import { ListRow } from '../components/list/ListGroup'
import { loadHostCatalog } from '../host-catalog/host-store'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { SettingsScreen, SettingsSection } from '../settings/settings-screen-frame'
import { troubleshootCommonIssues } from './troubleshoot-common-issues'

export function TroubleshootIssueScreen({
  id,
  onBack,
  includesNotifications
}: {
  id: string
  onBack: () => void
  includesNotifications?: boolean
}) {
  const t = useMobileTranslation()
  const [endpoints, setEndpoints] = useState<string[]>([])
  useEffect(() => {
    void loadHostCatalog().then(
      (hosts) => setEndpoints(hosts.map((host) => host.endpoint)),
      () => {}
    )
  }, [])
  const issue = troubleshootCommonIssues(t, endpoints, includesNotifications).find(
    (entry) => entry.id === id
  )
  return (
    <SettingsScreen
      title={issue?.title ?? t('diagnostics.troubleshootView.commonIssues', 'Common issues')}
      onBack={onBack}
    >
      {issue ? (
        <SettingsSection first>
          {issue.steps.map((step, index) => (
            <ListRow key={step} marker={String(index + 1)} title={step} wrapTitle />
          ))}
        </SettingsSection>
      ) : null}
    </SettingsScreen>
  )
}
