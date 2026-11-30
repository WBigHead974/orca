import { expect, it } from 'vitest'
import { createHarmonyRouter } from '../../harmony-web/router/harmony-router-state'

it('keeps the original Home entry below replacements and pops back to it', () => {
  const router = createHarmonyRouter({ resolveWorkspaceRoute: () => null })
  const home = router.getSnapshot().current

  router.replace('/pair-scan')
  router.replace({ pathname: '/pair-confirm', params: { code: 'a+#%' } })
  const confirmation = router.getSnapshot().current
  router.push('/settings')

  expect(router.back()).toBe(true)
  expect(router.getSnapshot().current).toBe(confirmation)
  expect(router.getSnapshot().stack.map(({ href }) => href)).toEqual([
    '/',
    '/pair-confirm?code=a%2B%23%25'
  ])
  expect(router.popToHome()).toBe(true)
  expect(router.getSnapshot().current).toBe(home)
  expect(router.canGoBack()).toBe(false)
})
