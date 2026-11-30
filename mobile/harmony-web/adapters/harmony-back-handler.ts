import {
  createPageBackConsumers,
  type PageBackConsumer
} from '../../src/mobile-web-shell/bridge/page-lifecycle/page-back-consumers'

declare global {
  interface Window {
    orcaHarmonyBack?: () => boolean
  }
}

export type HarmonyBackHandler = {
  // Returns false for an undeliverable press so the next consumer or native navigation takes it.
  readonly claim: (consumer: PageBackConsumer) => () => void
  readonly press: () => boolean
  readonly dispose: () => void
}

let activeBackHandler: HarmonyBackHandler | undefined

export function claimHarmonyBack(handler: PageBackConsumer): () => void {
  return activeBackHandler?.claim(handler) ?? (() => {})
}

export const BackHandler = {
  addEventListener(_event: 'hardwareBackPress', handler: () => boolean | null | undefined) {
    return { remove: claimHarmonyBack(() => Boolean(handler())) }
  },
  exitApp() {}
}

// Native evaluates window.orcaHarmonyBack; false moves the app to the background.
export function installHarmonyBackHandler(args: {
  // Shell-level consumers tried in order once no claimed sheet handled the press.
  readonly fallbacks?: readonly PageBackConsumer[]
}): HarmonyBackHandler {
  const fallbacks: readonly PageBackConsumer[] = args.fallbacks ?? []
  let pressed = false
  const consumers = createPageBackConsumers({
    publishClaim: () => {},
    onUnclaimed: () => {
      pressed = fallbacks.some((fallback) => fallback())
    }
  })
  const press = (): boolean => {
    pressed = true
    consumers.press()
    return pressed
  }
  window.orcaHarmonyBack = press
  const handler: HarmonyBackHandler = {
    claim: consumers.claim,
    press,
    dispose: () => {
      consumers.clear()
      if (window.orcaHarmonyBack === press) {
        window.orcaHarmonyBack = undefined
      }
      if (activeBackHandler === handler) {
        activeBackHandler = undefined
      }
    }
  }
  activeBackHandler = handler
  return handler
}
