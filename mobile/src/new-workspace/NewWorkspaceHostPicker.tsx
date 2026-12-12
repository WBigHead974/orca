import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'expo-router'
import { PickerModal } from '../components/sheets/PickerModal'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { hostPickerOptions } from '../host-catalog/selection/use-connected-host-picker'
import { selectConnectableHostProfiles } from '../host-catalog/host-catalog-selection'
import { loadHostCatalog } from '../host-catalog/host-store'
import type { HostProfile } from '../host-catalog/host-profile'

// Keep picker and loading drawer in the overlay’s window so the load can start as selection leaves.
export function NewWorkspaceHostPicker({
  hostIds,
  onPick,
  selectOnlyHost = false,
  onUnavailable
}: {
  hostIds?: readonly string[]
  onPick: (hostId: string) => void
  selectOnlyHost?: boolean
  onUnavailable?: (reason: 'empty' | 'failed') => void
}) {
  const t = useMobileTranslation()
  const router = useRouter()
  const hosts = useOfferedHosts(hostIds)
  const [open, setOpen] = useState(true)
  const pickedRef = useRef(false)
  useEffect(() => {
    if (hosts === null || pickedRef.current) {
      return
    }
    if (hosts === 'failed' || hosts.length === 0) {
      if (onUnavailable) {
        onUnavailable(hosts === 'failed' ? 'failed' : 'empty')
      } else {
        router.back()
      }
    } else if (selectOnlyHost && hosts.length === 1) {
      pickedRef.current = true
      onPick(hosts[0].id)
    }
  }, [hosts, onPick, onUnavailable, router, selectOnlyHost])
  const choices = Array.isArray(hosts) ? hosts : []
  return (
    <PickerModal
      title={t('newWorkspace.hostPicker.newWorkspaceOn', 'New workspace on')}
      visible={open && choices.length > (selectOnlyHost ? 1 : 0)}
      options={hostPickerOptions(t, choices)}
      selected=""
      onSelect={(hostId) => {
        pickedRef.current = true
        onPick(hostId)
      }}
      onClose={() => setOpen(false)}
      onAfterClose={() => {
        if (!pickedRef.current) {
          router.back()
        }
      }}
    />
  )
}

function useOfferedHosts(hostIds: readonly string[] | undefined): HostProfile[] | 'failed' | null {
  const [hosts, setHosts] = useState<HostProfile[] | 'failed' | null>(null)
  const key = hostIds?.join(',')
  useEffect(() => {
    let live = true
    void loadHostCatalog()
      .then((catalog) => {
        const profiles = selectConnectableHostProfiles(catalog)
        if (key === undefined) {
          return profiles
        }
        const byId = new Map(profiles.map((host) => [host.id, host] as const))
        return [...new Set(key.split(','))].flatMap((hostId) => byId.get(hostId) ?? [])
      })
      .catch(() => 'failed' as const)
      .then((offered) => {
        if (live) {
          setHosts(offered)
        }
      })
    return () => {
      live = false
    }
  }, [key])
  return hosts
}
