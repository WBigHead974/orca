import { useCallback } from 'react'
import { hostStackRouteHref } from '../../src/navigation/host-stack-navigation'
import type { useOpenHostStackRoute as useNativeOpenHostStackRoute } from '../../src/navigation/use-open-host-stack-route'
import { useRouter } from './harmony-router'

// The Harmony shell can open a workspace document at its final route directly.
export const useOpenHostStackRoute: typeof useNativeOpenHostStackRoute = () => {
  const router = useRouter()
  return useCallback(
    (_hostId, target) => {
      router.push(hostStackRouteHref(target))
    },
    [router]
  )
}
