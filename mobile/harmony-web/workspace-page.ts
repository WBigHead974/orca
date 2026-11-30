import { createBridgeHost } from '../src/mobile-web-shell/host-bridge/bridge-host'
import {
  BRIDGE_FAULT_GRANT,
  BRIDGE_LONG_EXTERNAL_LINK_GRANT,
  BRIDGE_RPC_ENVELOPE_GRANT
} from '../src/mobile-web-shell/bridge/protocol/bridge-frame-fields'
import type { BridgeColorScheme } from '../src/mobile-web-shell/bridge/protocol/bridge-envelope'
import {
  BRIDGE_MAX_ROUTE_HREF_CHARS,
  BRIDGE_ROUTE_HREF_PATTERN
} from '../src/mobile-web-shell/bridge/protocol/bridge-caps'
import type { BridgeInitRoute } from '../src/mobile-web-shell/bridge/protocol/bridge-init-route'
import { BridgeInitRouteSchema } from '../src/mobile-web-shell/bridge/protocol/bridge-init-route'
import {
  clipboardReadParamsSchema,
  clipboardWriteParamsSchema,
  linkOpenParamsSchema,
  storageReadParamsSchema
} from '../src/mobile-web-shell/bridge/native-capabilities/bridge-native-verbs'
import { BRIDGE_STORE_VERB } from '../src/mobile-web-shell/bridge/native-capabilities/bridge-store-verb'
import { BRIDGE_HAPTICS_GRANT } from '../src/mobile-web-shell/bridge/native-capabilities/bridge-haptics-notify'
import { serveDeviceStoreVerb } from '../src/mobile-web-shell/native-capabilities/device-store-verb-server'
import { BRIDGE_SCREENCAST_BINARY_GRANT } from '../src/mobile-web-shell/bridge/screencast/bridge-screencast-grant'
import {
  matchesRoutePattern,
  routeViewOf,
  type MobileWebPageRoute
} from '../src/mobile-web-shell/routing/page-route-policy'
import {
  isPageStorageKeyForRoute,
  pageStorageEntriesForInit,
  pageStorageKeysForRoute,
  PAGE_STORAGE_MAX_VALUE_CHARS
} from '../src/mobile-web-shell/page-storage/page-storage-keys'
import { getBrowserLanguageDetection } from '../../src/shared/i18n/ui-locale'
import type { HarmonyHost } from './runtime'
import { readHarmonyClipboardText, writeHarmonyClipboardText } from './adapters/harmony-clipboard'
import { serveHarmonyHaptic } from './adapters/harmony-haptics'
import { processDeviceStore } from './adapters/harmony-device-store'
import { openExternalLink } from './adapters/harmony-external-link'
import {
  harmonyKeyboardInsetSource,
  harmonySafeAreaSource,
  publishHarmonyInsetsTo
} from './adapters/harmony-safe-area-provider'

declare const ORCA_HARMONY_BUILD_ID: string
declare const ORCA_HARMONY_PAGE_ORIGIN: string
declare const ORCA_HARMONY_PAGE_ROUTES: readonly MobileWebPageRoute[]

const PAGE_STARTUP_TIMEOUT = 15_000
const STORAGE_PREFIX = 'orca:harmony:page:'
const STORAGE_READ = 'native.storage.read'
const supported = new Set([
  'navigate',
  'storage',
  'externalLink',
  BRIDGE_SCREENCAST_BINARY_GRANT,
  BRIDGE_STORE_VERB,
  BRIDGE_HAPTICS_GRANT,
  'native.clipboard.read',
  'native.clipboard.write',
  'native.link.open'
])
const pageRoutes = ORCA_HARMONY_PAGE_ROUTES.map((route) => ({
  ...route,
  grants: route.grants.filter((grant) => supported.has(grant)),
  optionalGrants: (route.optionalGrants ?? []).filter((grant) => supported.has(grant))
}))

export function workspaceRoute(
  href: string,
  hostId: string
): (BridgeInitRoute & { pattern: string }) | null {
  if (href.length > BRIDGE_MAX_ROUTE_HREF_CHARS || !BRIDGE_ROUTE_HREF_PATTERN.test(href)) {
    return null
  }
  const normalized = new URL(href, ORCA_HARMONY_PAGE_ORIGIN)
  const [empty, area, routeHost] = normalized.pathname.split('/')
  if (
    normalized.origin !== ORCA_HARMONY_PAGE_ORIGIN ||
    empty !== '' ||
    area !== 'h' ||
    routeHost !== encodeURIComponent(hostId)
  ) {
    return null
  }
  const match = pageRoutes.find(({ pathname }) =>
    matchesRoutePattern(normalized.pathname, pathname)
  )
  if (match === undefined) {
    return null
  }
  const route = BridgeInitRouteSchema.safeParse({
    pathname: normalized.pathname,
    params: Object.fromEntries(normalized.searchParams)
  })
  return route.success ? { ...route.data, pattern: match.pathname } : null
}

export type WorkspacePage = { back: () => boolean; dispose: () => void }

export function mountWorkspacePage(args: {
  container: HTMLElement
  connection: HarmonyHost
  route: BridgeInitRoute
  onNavigate: (href: string, replace: boolean) => void
  onBack: () => boolean
  onPaint: () => void
  onFault: () => void
  onExternalLink: (url: string) => void
}): WorkspacePage {
  const { route, connection } = args
  const { host } = connection
  const view = routeViewOf(pageRoutes, route.pathname)
  let heldRoute = route
  const storageKey = (key: string) => `${STORAGE_PREFIX}${encodeURIComponent(host.id)}:${key}`
  function readPreference(key: string): string | null {
    try {
      return localStorage.getItem(storageKey(key))
    } catch {
      return null
    }
  }
  const frame = document.createElement('iframe')
  frame.title = host.name
  frame.sandbox.add('allow-scripts', 'allow-same-origin')
  frame.referrerPolicy = 'no-referrer'
  frame.src = `${ORCA_HARMONY_PAGE_ORIGIN}/mobile/index.html`

  const theme = matchMedia('(prefers-color-scheme: dark)')
  const colorScheme = (): BridgeColorScheme => (theme.matches ? 'dark' : 'light')
  const uiLocale = () => getBrowserLanguageDetection().locale
  const startupTimer = window.setTimeout(args.onFault, PAGE_STARTUP_TIMEOUT)
  let round = 0
  let disposed = false
  let pageClaimedBack = false
  const bridge = createBridgeHost({
    ...view,
    client: connection.client,
    buildId: ORCA_HARMONY_BUILD_ID,
    sessionId: crypto.randomUUID(),
    route,
    colorScheme: colorScheme(),
    uiLocale: uiLocale(),
    safeAreaInsets: harmonySafeAreaSource.read(),
    keyboardInset: harmonyKeyboardInsetSource.read(),
    shellGrants: [
      BRIDGE_FAULT_GRANT,
      BRIDGE_RPC_ENVELOPE_GRANT,
      BRIDGE_LONG_EXTERNAL_LINK_GRANT,
      'native.link.open'
    ],
    sessionEstablished: false,
    host,
    readHostStatus: connection.readStatus,
    readClientIdentity: () => connection.clientId,
    post: (json) => {
      frame.contentWindow?.postMessage(json, ORCA_HARMONY_PAGE_ORIGIN)
      return Promise.resolve()
    },
    readStorage: () => {
      const held: Record<string, string> = {}
      for (const key of pageStorageKeysForRoute(host.id, heldRoute.pathname)) {
        const value = readPreference(key)
        if (value !== null) {
          held[key] = value
        }
      }
      const { entries, oversize } = pageStorageEntriesForInit(held)
      return { storage: entries, storageOversize: oversize }
    },
    onStorageWrite: (key, value) => {
      if (value === null) {
        localStorage.removeItem(storageKey(key))
      } else {
        localStorage.setItem(storageKey(key), value)
      }
    },
    serveNativeVerb: async (verb, params) => {
      if (verb === BRIDGE_STORE_VERB) {
        return serveDeviceStoreVerb(processDeviceStore(), host.id, params)
      }
      if (verb === 'native.clipboard.read') {
        clipboardReadParamsSchema.parse(params)
        return { value: await readHarmonyClipboardText() }
      }
      if (verb === 'native.clipboard.write') {
        const { value } = clipboardWriteParamsSchema.parse(params)
        await writeHarmonyClipboardText(value)
        return { written: true }
      }
      if (verb === 'native.link.open') {
        const { url } = linkOpenParamsSchema.parse(params)
        const opened = await openExternalLink(url)
        return { opened }
      }
      if (verb !== STORAGE_READ || !view.ownsHostArea) {
        throw new Error('Unavailable on HarmonyOS')
      }
      const { key } = storageReadParamsSchema.parse(params)
      if (!isPageStorageKeyForRoute(key, host.id, heldRoute.pathname, true)) {
        throw new Error('Preference is outside this host')
      }
      const value = readPreference(key)
      return {
        value: value !== null && value.length <= PAGE_STORAGE_MAX_VALUE_CHARS ? value : null
      }
    },
    onPageReady: () => {},
    onPagePainted: () => {
      window.clearTimeout(startupTimer)
      args.onPaint()
    },
    onPageFault: args.onFault,
    onRouteRefused: args.onFault,
    onNavigate: args.onNavigate,
    onNavigateBack: () => (args.onBack() ? 'popped' : 'nothing-to-pop'),
    onExternalLink: args.onExternalLink,
    onHaptic: serveHarmonyHaptic,
    onPageBackClaim: (claimed) => {
      pageClaimedBack = claimed
    },
    onPageLocation: () => {},
    onRouteParamClear: (parameter, value) => {
      if (heldRoute.params?.[parameter] === value) {
        const params = { ...heldRoute.params }
        delete params[parameter]
        heldRoute = { ...heldRoute, params }
        bridge.publishRoute(heldRoute)
      }
    }
  })
  const stopStatus = connection.subscribeStatus(bridge.publishHostStatus)
  const stopInsets = publishHarmonyInsetsTo(bridge)
  const publishColorScheme = () => bridge.publishColorScheme(colorScheme())
  const publishUiLocale = () => bridge.publishUiLocale(uiLocale())
  const receive = (event: MessageEvent<unknown>) => {
    if (
      event.origin === ORCA_HARMONY_PAGE_ORIGIN &&
      event.source === frame.contentWindow &&
      typeof event.data === 'string'
    ) {
      bridge.receive(event.data)
    }
  }
  function sendVisibility(): void {
    if (document.hidden) {
      bridge.sendAppFrame({ type: 'appInactive' })
    } else {
      connection.client.notifyForeground('app-resume')
      bridge.sendAppFrame({ type: 'appResumed', round: ++round })
    }
  }
  theme.addEventListener('change', publishColorScheme)
  window.addEventListener('languagechange', publishUiLocale)
  window.addEventListener('message', receive)
  document.addEventListener('visibilitychange', sendVisibility)
  args.container.replaceChildren(frame)
  return {
    back: () => pageClaimedBack && bridge.sendBack(),
    dispose: () => {
      if (disposed) {
        return
      }
      disposed = true
      window.clearTimeout(startupTimer)
      stopStatus()
      stopInsets()
      theme.removeEventListener('change', publishColorScheme)
      window.removeEventListener('languagechange', publishUiLocale)
      window.removeEventListener('message', receive)
      document.removeEventListener('visibilitychange', sendVisibility)
      bridge.dispose()
      frame.remove()
    }
  }
}
