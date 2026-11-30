import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react'
import type { HarmonySearchParams } from './harmony-route'
import type { HarmonyRouteEntry, HarmonyRouter } from './harmony-router-state'

export {
  createHarmonyRouter,
  type HarmonyRouteEntry,
  type HarmonyRouter
} from './harmony-router-state'

const RouterContext = createContext<HarmonyRouter | null>(null)
const RouteContext = createContext<HarmonyRouteEntry | null>(null)

export function HarmonyRouterProvider({
  router,
  children
}: {
  router: HarmonyRouter
  children: ReactNode
}) {
  return <RouterContext.Provider value={router}>{children}</RouterContext.Provider>
}

export function HarmonyRouteProvider({
  entry,
  children
}: {
  entry: HarmonyRouteEntry
  children: ReactNode
}) {
  return <RouteContext.Provider value={entry}>{children}</RouteContext.Provider>
}

export function useRouter(): HarmonyRouter {
  const router = useContext(RouterContext)
  if (router === null) {
    throw new Error('HarmonyRouterProvider is missing')
  }
  return router
}

export function useFocusEffect(effect: () => void | (() => void)): void {
  const router = useRouter()
  const entryId = useContext(RouteContext)?.id
  const getFocused = () => entryId === undefined || router.getSnapshot().current.id === entryId
  const focused = useSyncExternalStore(router.subscribe, getFocused, getFocused)
  useEffect(() => {
    if (focused) {
      return effect()
    }
  }, [effect, focused])
}

export function usePathname(): string {
  const router = useRouter()
  const getPathname = () => decodeURIComponent(router.getSnapshot().current.pathname)
  return useSyncExternalStore(router.subscribe, getPathname, getPathname)
}

export function useLocalSearchParams<T extends HarmonySearchParams = HarmonySearchParams>(): T {
  const router = useRouter()
  const entry = useContext(RouteContext)
  const getParams = () => (entry ?? router.getSnapshot().current).params
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: As in Expo Router, the screen declares its expected params from the route contract.
  return useSyncExternalStore(router.subscribe, getParams, getParams) as T
}

export function useGlobalSearchParams<T extends HarmonySearchParams = HarmonySearchParams>(): T {
  const router = useRouter()
  const getParams = () => router.getSnapshot().current.params
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: As in Expo Router, the screen declares its expected params from the route contract.
  return useSyncExternalStore(router.subscribe, getParams, getParams) as T
}
