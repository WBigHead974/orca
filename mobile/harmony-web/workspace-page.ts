import { createBridgeHost } from '../src/mobile-web-shell/host-bridge/bridge-host'
import {
  BRIDGE_FAULT_GRANT,
  BRIDGE_LONG_EXTERNAL_LINK_GRANT,
  BRIDGE_RPC_ENVELOPE_GRANT
} from '../src/mobile-web-shell/bridge/protocol/bridge-frame-fields'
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
import { BRIDGE_SPEECH_VERB } from '../src/mobile-web-shell/bridge/native-capabilities/bridge-speech-verbs'
import { BRIDGE_HAPTICS_GRANT } from '../src/mobile-web-shell/bridge/native-capabilities/bridge-haptics-notify'
import { serveDeviceStoreVerb } from '../src/mobile-web-shell/native-capabilities/device-store-verb-server'
import { BRIDGE_SCREENCAST_BINARY_GRANT } from '../src/mobile-web-shell/bridge/screencast/bridge-screencast-grant'
import {
  matchesRoutePattern,
  routeViewOf,
  type MobileWebPageRoute
} from '../src/mobile-web-shell/routing/page-route-policy'
import { getMobileUiLocale, subscribeMobileUiLanguage } from '../src/i18n/mobile-i18n'
import { getMobileColorScheme, subscribeMobileColorScheme } from '../src/theme/mobile-theme'
import type { HarmonyHost } from './runtime'
import { readHarmonyClipboardText, writeHarmonyClipboardText } from './adapters/harmony-clipboard'
import {
  createHarmonyDictation,
  HARMONY_DICTATION_GRANTS,
  isHarmonyAudioVerb
} from './adapters/harmony-dictation'
import { serveHarmonyHaptic } from './adapters/harmony-haptics'
import {
  createHarmonyPhotoLibrary,
  HARMONY_PHOTO_VERBS,
  isHarmonyPhotoVerb
} from './adapters/harmony-photo-library'
import { processDeviceStore } from './adapters/harmony-device-store'
import { openExternalLink } from './adapters/harmony-external-link'
import {
  harmonyKeyboardInsetSource,
  harmonySafeAreaSource,
  publishHarmonyInsetsTo
} from './adapters/harmony-safe-area-provider'
import {
  readWorkspaceAreaPreference,
  subscribeWorkspacePageSettings,
  workspacePageStorage,
  writeWorkspacePagePreference
} from './workspace-page-storage'

declare const ORCA_HARMONY_BUILD_ID: string
declare const ORCA_HARMONY_PAGE_ORIGIN: string
declare const ORCA_HARMONY_PAGE_ROUTES: readonly MobileWebPageRoute[]

const PAGE_STARTUP_TIMEOUT = 15_000
const STORAGE_READ = 'native.storage.read'
const supported = new Set([
  'navigate',
  'storage',
  'externalLink',
  BRIDGE_SCREENCAST_BINARY_GRANT,
  BRIDGE_STORE_VERB,
  BRIDGE_HAPTICS_GRANT,
  ...HARMONY_DICTATION_GRANTS,
  'native.clipboard.read',
  'native.clipboard.write',
  'native.link.open'
])
const pageRoutes = ORCA_HARMONY_PAGE_ROUTES.map((route) => {
  const hasPhotoLibrary = route.grants.includes('native.media.pick')
  return {
    ...route,
    grants: route.grants.filter((grant) => supported.has(grant)),
    optionalGrants: [
      ...(route.optionalGrants ?? []).filter((grant) => supported.has(grant)),
      ...(hasPhotoLibrary ? HARMONY_PHOTO_VERBS : [])
    ]
  }
})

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
  const photos = createHarmonyPhotoLibrary()
  const dictation = createHarmonyDictation()
  let heldRoute = route
  const frame = document.createElement('iframe')
  frame.title = host.name
  frame.sandbox.add('allow-scripts', 'allow-same-origin')
  frame.referrerPolicy = 'no-referrer'
  frame.src = `${ORCA_HARMONY_PAGE_ORIGIN}/mobile/index.html`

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
    colorScheme: getMobileColorScheme(),
    uiLocale: getMobileUiLocale(),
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
    readStorage: () => workspacePageStorage(host.id, heldRoute.pathname),
    onStorageWrite: (key, value) => writeWorkspacePagePreference(host.id, key, value),
    serveNativeVerb: async (verb, params) => {
      if (isHarmonyPhotoVerb(verb)) {
        return photos.serve(verb, params)
      }
      if (isHarmonyAudioVerb(verb)) {
        return dictation.serveAudio(verb, params)
      }
      if (verb === BRIDGE_SPEECH_VERB) {
        return dictation.serveSpeech(params)
      }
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
      return readWorkspaceAreaPreference(host.id, heldRoute.pathname, key)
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
  const stopTheme = subscribeMobileColorScheme(() =>
    bridge.publishColorScheme(getMobileColorScheme())
  )
  const stopLocale = subscribeMobileUiLanguage(() => bridge.publishUiLocale(getMobileUiLocale()))
  const stopStorage = subscribeWorkspacePageSettings(bridge.publishStorage)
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
      stopTheme()
      stopLocale()
      stopStorage()
      window.removeEventListener('message', receive)
      document.removeEventListener('visibilitychange', sendVisibility)
      bridge.dispose()
      photos.dispose()
      dictation.dispose()
      frame.remove()
    }
  }
}
