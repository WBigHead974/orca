import { useLocalSearchParams, useRouter } from 'expo-router'
import { TroubleshootIssueScreen } from '../src/diagnostics/troubleshoot-issue-screen'
import { firstParam } from '../src/navigation/route-param-reader'

export default function NativeTroubleshootIssueRoute() {
  const router = useRouter()
  const id = firstParam(useLocalSearchParams<{ id?: string }>().id)
  return <TroubleshootIssueScreen id={id} onBack={() => router.back()} />
}
