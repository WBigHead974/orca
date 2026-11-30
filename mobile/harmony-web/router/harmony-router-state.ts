import type { RouterHref } from '../../src/navigation/route-href'
import {
  homeRoute,
  resolveHarmonyRoute,
  type HarmonyRoute,
  type ResolveWorkspaceRoute
} from './harmony-route'

export type HarmonyRouteEntry = HarmonyRoute & { readonly id: number }

type HarmonyRouterSnapshot = Readonly<{
  stack: readonly [HarmonyRouteEntry, ...HarmonyRouteEntry[]]
  current: HarmonyRouteEntry
}>

type RouteListener = () => void

export type HarmonyRouter = {
  getSnapshot: () => HarmonyRouterSnapshot
  subscribe: (listener: RouteListener) => () => void
  push: (target: RouterHref) => boolean
  replace: (target: RouterHref) => boolean
  dismissTo: (target: RouterHref) => boolean
  back: () => boolean
  canGoBack: () => boolean
  popToHome: () => boolean
}

export function createHarmonyRouter({
  resolveWorkspaceRoute
}: {
  resolveWorkspaceRoute: ResolveWorkspaceRoute
}): HarmonyRouter {
  const homeEntry: HarmonyRouteEntry = { ...homeRoute, id: 0 }
  let nextId = 1
  let snapshot: HarmonyRouterSnapshot = { stack: [homeEntry], current: homeEntry }
  const listeners = new Set<RouteListener>()

  function publish(stack: HarmonyRouterSnapshot['stack']): void {
    snapshot = { stack, current: stack.at(-1) ?? stack[0] }
    for (const listener of listeners) {
      listener()
    }
  }

  const canGoBack = () => snapshot.stack.length > 1

  function open(target: RouterHref, replace: boolean): boolean {
    const route = resolveHarmonyRoute(target, resolveWorkspaceRoute)
    if (route === null) {
      return false
    }
    const [home, ...screens] = snapshot.stack
    if (route.kind === 'home') {
      if (canGoBack() || route.href !== home.href) {
        publish([route.href === home.href ? home : { ...route, id: home.id }])
      }
    } else {
      if (replace) {
        screens.pop()
      }
      publish([home, ...screens, { ...route, id: nextId++ }])
    }
    return true
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    push: (target) => open(target, false),
    replace: (target) => open(target, true),
    dismissTo: (target) => {
      const route = resolveHarmonyRoute(target, resolveWorkspaceRoute)
      if (route === null) {
        return false
      }
      const index = snapshot.stack.findLastIndex(({ href }) => href === route.href)
      if (index === -1) {
        return open(target, true)
      }
      if (index < snapshot.stack.length - 1) {
        const [home, ...screens] = snapshot.stack
        publish([home, ...screens.slice(0, index)])
      }
      return true
    },
    back: () => {
      if (!canGoBack()) {
        return false
      }
      const [home, ...screens] = snapshot.stack
      screens.pop()
      publish([home, ...screens])
      return true
    },
    canGoBack,
    popToHome: () => {
      if (!canGoBack()) {
        return false
      }
      publish([snapshot.stack[0]])
      return true
    }
  }
}
