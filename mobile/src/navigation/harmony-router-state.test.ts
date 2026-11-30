import { expect, it } from 'vitest'
import { createHarmonyRouter } from '../../harmony-web/router/harmony-router-state'

it('keeps the original Home entry below replacements and pops back to it', () => {
  const router = createHarmonyRouter({ resolveWorkspaceRoute: () => null })
  const home = router.getSnapshot().current

  router.replace('/pair-scan')
  router.replace('/pair-confirm')
  const confirmation = router.getSnapshot().current
  router.push('/settings')

  expect(router.back()).toBe(true)
  expect(router.getSnapshot().current).toBe(confirmation)
  expect(router.getSnapshot().stack.map(({ href }) => href)).toEqual(['/', '/pair-confirm'])
  expect(router.popToHome()).toBe(true)
  expect(router.getSnapshot().current).toBe(home)
  expect(router.canGoBack()).toBe(false)
})

it('keeps pasted credentials out of all pairing routes', () => {
  const router = createHarmonyRouter({ resolveWorkspaceRoute: () => null })

  for (const pathname of ['/pair', '/pair-confirm', '/pair-scan']) {
    router.replace({ pathname, params: { code: 'a+#%' } })
    const { href, params } = router.getSnapshot().current
    expect({ href, params }).toEqual({ href: pathname, params: {} })
  }
})
