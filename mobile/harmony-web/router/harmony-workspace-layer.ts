import { openExternalLink } from '../adapters/harmony-external-link'
import { localize, pairingErrorMessage } from '../picker-locale'
import { node } from '../picker-elements'
import { openHarmonyWorkspaceHost } from '../runtime'
import { mountWorkspacePage, workspaceRoute } from '../workspace-page'
import { resolveHarmonyRoute } from './harmony-route'
import type { HarmonyRouteEntry, HarmonyRouter } from './harmony-router'

type WorkspaceEntry = Extract<HarmonyRouteEntry, { kind: 'workspace' }>

export function createHarmonyWorkspaceLayer(router: HarmonyRouter) {
  const layer = node('host-view')
  const container = node('workspace-frame')
  const loading = node('workspace-loading')
  const notice = node('workspace-notice')
  const noticeText = node('notice-text')
  let closePage: (() => void) | undefined
  let sendPageBack: (() => boolean) | undefined

  function dismissNotice(): boolean {
    if (notice.hidden) {
      return false
    }
    notice.hidden = true
    return true
  }

  function showNotice(text: string): void {
    noticeText.textContent = text
    notice.hidden = false
  }

  function open(entry: WorkspaceEntry, onFault: (message: string) => void): () => void {
    const isCurrent = () => router.getSnapshot().current.id === entry.id
    let cancelled = false
    const overlay = entry.route.pathname.endsWith('/new-workspace')
    layer.toggleAttribute('data-overlay', overlay)
    layer.hidden = false
    loading.hidden = false
    dismissNotice()
    const fail = (message: string) => {
      if (!cancelled && isCurrent()) {
        router.back()
        onFault(message)
      }
    }

    void openHarmonyWorkspaceHost(entry.hostId)
      .then((connection) => {
        if (cancelled || !isCurrent()) {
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
                showNotice(
                  localize('This screen is unavailable on HarmonyOS.', '此页面暂未在鸿蒙版提供。')
                )
                return
              }
              if (replace) {
                router.replace(next.href)
              } else {
                router.push(next.href)
              }
            },
            onBack: () => isCurrent() && router.back(),
            onPaint: () => {
              loading.hidden = true
            },
            onFault: () => {
              queueMicrotask(() =>
                fail(localize('Workspaces could not open. Try again.', '无法打开工作区，请重试。'))
              )
            },
            onExternalLink(url) {
              void openExternalLink(url).then((opened) => {
                if (!opened && isCurrent()) {
                  showNotice(
                    localize('This link could not open on HarmonyOS.', '鸿蒙版无法打开此链接。')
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
      .catch((error: unknown) => fail(pairingErrorMessage(error)))

    return () => {
      cancelled = true
      sendPageBack = undefined
      closePage?.()
      closePage = undefined
      dismissNotice()
      layer.hidden = true
    }
  }

  node('notice-close').addEventListener('click', dismissNotice)
  return { open, dismissNotice, back: () => sendPageBack?.() ?? false }
}
