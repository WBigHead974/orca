import { BRIDGE_ROUTE_HREF_PATTERN } from '../../src/mobile-web-shell/bridge/protocol/bridge-caps'
import type { BridgeInitRoute } from '../../src/mobile-web-shell/bridge/protocol/bridge-init-route'
import { stringifyRouteHref, type RouterHref } from '../../src/navigation/route-href'

const shellScreens = new Set([
  '/about',
  '/appearance-settings',
  '/browser-settings',
  '/connection-log',
  '/mobile-onboarding',
  '/native-chat-settings',
  '/notification-opt-in',
  '/notifications',
  '/settings',
  '/terminal-font-settings',
  '/terminal-keys',
  '/terminal-settings',
  '/troubleshoot',
  '/troubleshoot-issue',
  '/voice-settings'
])

export function isHarmonyPairingScreen(pathname: string): boolean {
  return pathname === '/pair' || pathname === '/pair-confirm' || pathname === '/pair-scan'
}

export type HarmonySearchParams = Readonly<Record<string, string | string[] | undefined>>

type Location = Readonly<{
  href: string
  pathname: string
  params: HarmonySearchParams
}>

export type HarmonyRoute = Location &
  (
    | { readonly kind: 'home' }
    | { readonly kind: 'screen' }
    | { readonly kind: 'overlay' }
    | { readonly kind: 'workspace'; readonly hostId: string; readonly route: BridgeInitRoute }
  )

export type ResolveWorkspaceRoute = (
  href: string,
  hostId: string
) => (BridgeInitRoute & { pattern: string }) | null

export const homeRoute: HarmonyRoute = { kind: 'home', href: '/', pathname: '/', params: {} }

function queryParams(search: URLSearchParams): HarmonySearchParams {
  const params = new Map<string, string | string[]>()
  for (const [key, value] of search) {
    const previous = params.get(key)
    if (Array.isArray(previous)) {
      previous.push(value)
    } else {
      params.set(key, previous === undefined ? value : [previous, value])
    }
  }
  return Object.fromEntries(params)
}

function parseLocation(target: RouterHref): (Location & { segments: string[] }) | null {
  try {
    const href = stringifyRouteHref(target)
    if (!BRIDGE_ROUTE_HREF_PATTERN.test(href)) {
      return null
    }
    const queryStart = href.indexOf('?')
    const rawPath = queryStart === -1 ? href : href.slice(0, queryStart)
    const parts = rawPath.replace(/\/$/, '').slice(1).split('/')
    if (parts.some((part) => part.startsWith('[') && part.endsWith(']'))) {
      return null
    }
    const segments = parts.map((part) => decodeURIComponent(part))
    const pathname = `/${segments.map((segment) => encodeURIComponent(segment)).join('/')}`
    const search = new URLSearchParams(queryStart === -1 ? '' : href.slice(queryStart + 1))
    search.sort()
    const query = search.toString()
    return {
      href: query === '' ? pathname : `${pathname}?${query}`,
      pathname,
      params: queryParams(search),
      segments
    }
  } catch {
    return null
  }
}

function workspacePathParams(pattern: string, segments: string[]): HarmonySearchParams {
  return Object.fromEntries(
    pattern
      .slice(1)
      .split('/')
      .flatMap((part, index): [string, string | string[]][] => {
        if (part.startsWith('[...') && part.endsWith(']')) {
          return [[part.slice(4, -1), segments.slice(index)]]
        }
        const segment = segments[index]
        return part.startsWith('[') && part.endsWith(']') && segment !== undefined
          ? [[part.slice(1, -1), segment]]
          : []
      })
  )
}

export function resolveHarmonyRoute(
  target: RouterHref,
  resolveWorkspaceRoute: ResolveWorkspaceRoute
): HarmonyRoute | null {
  const parsed = parseLocation(target)
  if (parsed === null) {
    return null
  }
  const { segments, ...location } = parsed
  if (location.pathname === '/') {
    return location.href === '/' ? homeRoute : { ...location, kind: 'home' }
  }
  if (location.pathname === '/new-workspace') {
    return { ...location, kind: 'overlay' }
  }
  if (isHarmonyPairingScreen(location.pathname)) {
    const { pathname } = location
    return { kind: 'screen', href: pathname, pathname, params: {} }
  }
  if (shellScreens.has(location.pathname)) {
    return { ...location, kind: 'screen' }
  }
  const [prefix, hostId, child] = segments
  if (prefix !== 'h' || !hostId) {
    return null
  }
  if (child === 'edit' && segments.length === 3) {
    return { ...location, kind: 'screen', params: { ...location.params, hostId } }
  }
  const workspace = resolveWorkspaceRoute(location.href, hostId)
  if (workspace === null) {
    return null
  }
  const { pattern, ...route } = workspace
  return {
    ...location,
    kind: 'workspace',
    hostId,
    route,
    params: { ...location.params, ...workspacePathParams(pattern, segments), hostId }
  }
}
