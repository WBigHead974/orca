import { subscribeMobileUiLanguage, translate } from '../../src/i18n/mobile-i18n'
import { isOverlayPageRoute } from '../../src/new-workspace/overlay-page-route'
import { openExternalLink } from '../adapters/harmony-external-link'
import { node } from '../picker-elements'
import { harmonyConnectionErrorMessage, openHarmonyWorkspaceHost } from '../runtime'
import { mountWorkspacePage, workspaceRoute } from '../workspace-page'
import { resolveHarmonyRoute } from './harmony-route'
import type { HarmonyRouteEntry, HarmonyRouter } from './harmony-router'

type WorkspaceEntry = Extract<HarmonyRouteEntry, { kind: 'workspace' }>

export function isHarmonyWorkspaceOverlay(
  entry: HarmonyRouteEntry
): entry is WorkspaceEntry & { pathname: `/h/${string}/new-workspace` } {
  return entry.kind === 'workspace' && isOverlayPageRoute(entry.pathname)
}

export function createHarmonyWorkspaceLayer(router: HarmonyRouter) {
  const layer = node('host-view')
  const container = node('workspace-frame')
  const loading = node('workspace-loading')
  const notice = node('workspace-notice')
  const noticeText = node('notice-text')
  const noticeClose = node('notice-close')
  let noticeLabel: (() => string) | undefined
  let closePage: (() => void) | undefined
  let sendPageBack: (() => boolean) | undefined
  let reportCoveredFault: (() => void) | undefined
  let paintedEntryId: number | null = null
  const paintListeners = new Set<() => void>()

  function publishPaintedEntry(id: number | null): void {
    if (paintedEntryId !== id) {
      paintedEntryId = id
      paintListeners.forEach((listener) => listener())
    }
  }

  function translateWorkspaceChrome(): void {
    layer.setAttribute('aria-label', translate('harmony.workspace.title', 'Orca workspaces'))
    loading.textContent = translate('harmony.workspace.opening', 'Opening workspaces…')
    noticeClose.textContent = translate('common.close', 'Close')
    if (noticeLabel) {
      noticeText.textContent = noticeLabel()
    }
  }

  function dismissNotice(): boolean {
    if (notice.hidden) {
      return false
    }
    notice.hidden = true
    noticeLabel = undefined
    return true
  }

  function showNotice(label: () => string): void {
    noticeLabel = label
    noticeText.textContent = label()
    notice.hidden = false
  }

  function open(entry: WorkspaceEntry, onFault: (message: string) => void): () => void {
    const isCurrent = () => router.getSnapshot().current.id === entry.id
    let cancelled = false
    const overlay = isHarmonyWorkspaceOverlay(entry)
    layer.toggleAttribute('data-overlay', overlay)
    layer.hidden = false
    loading.hidden = overlay
    container.style.opacity = overlay ? '0' : ''
    container.inert = overlay
    dismissNotice()
    translateWorkspaceChrome()
    const stopTranslating = subscribeMobileUiLanguage(translateWorkspaceChrome)
    const fail = (message: string) => {
      if (cancelled) {
        return
      }
      if (!isCurrent()) {
        reportCoveredFault = () => fail(message)
        return
      }
      router.back()
      onFault(message)
    }

    void openHarmonyWorkspaceHost(entry.hostId)
      .then((connection) => {
        if (cancelled) {
          connection.dispose()
          return
        }
        try {
          const page = mountWorkspacePage({
            container,
            connection,
            route: entry.route,
            onNavigate(href, replace) {
              if (!isCurrent()) {
                return
              }
              const next = resolveHarmonyRoute(href, workspaceRoute)
              if (
                !next ||
                (next.kind === 'workspace' && next.hostId !== entry.hostId) ||
                (next.pathname.startsWith('/h/') && next.params.hostId !== entry.hostId)
              ) {
                showNotice(() =>
                  translate(
                    'harmony.shell.screenUnavailable',
                    'This screen is unavailable on HarmonyOS.'
                  )
                )
                return
              }
              if (overlay || replace) {
                router.replace(next.href)
              } else {
                router.push(next.href)
              }
            },
            onBack: () => isCurrent() && router.back(),
            onPaint: () => {
              container.style.opacity = ''
              container.inert = false
              loading.hidden = true
              publishPaintedEntry(entry.id)
            },
            onFault: () => {
              queueMicrotask(() =>
                fail(
                  translate('harmony.workspace.openFailed', 'Workspaces could not open. Try again.')
                )
              )
            },
            onExternalLink(url) {
              void openExternalLink(url).then((opened) => {
                if (!opened && isCurrent()) {
                  showNotice(() =>
                    translate(
                      'settings.aboutScreen.openLinkFailed',
                      'Could not open the link. Try again.'
                    )
                  )
                }
              })
            }
          })
          sendPageBack = page.back
          closePage = () => {
            page.dispose()
            connection.dispose()
          }
        } catch (error) {
          connection.dispose()
          throw error
        }
      })
      .catch((error: unknown) => fail(harmonyConnectionErrorMessage(error)))

    return () => {
      cancelled = true
      stopTranslating()
      sendPageBack = undefined
      reportCoveredFault = undefined
      closePage?.()
      closePage = undefined
      dismissNotice()
      layer.hidden = true
      publishPaintedEntry(null)
    }
  }

  noticeClose.addEventListener('click', dismissNotice)
  return {
    open,
    setCovered(covered: boolean) {
      layer.inert = covered
      layer.toggleAttribute('data-covered', covered)
      if (!covered && reportCoveredFault) {
        const report = reportCoveredFault
        reportCoveredFault = undefined
        queueMicrotask(report)
      }
    },
    dismissNotice: () => !layer.inert && dismissNotice(),
    back: () => !layer.inert && (sendPageBack?.() ?? false),
    overlayContainer: layer,
    getPaintedEntryId: () => paintedEntryId,
    subscribePaintedEntry(listener: () => void) {
      paintListeners.add(listener)
      return () => paintListeners.delete(listener)
    }
  }
}
