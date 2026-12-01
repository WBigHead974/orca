import { expect, it, vi } from 'vitest'
import shellStorage, { initializeHarmonySettings } from '../../harmony-web/shell-storage'
import { workspacePageStorage } from '../../harmony-web/workspace-page-storage'

it('carries forward a saved setting without replacing another computer’s value before an edit', async () => {
  const key = 'orca:nativeChatText'
  const oldMain = '{"size":18}'
  const oldOther = '{"size":15}'
  const entries = new Map([
    ['orca:harmony:page:main%3Apc:orca:nativeChatText', oldMain],
    ['orca:harmony:page:other:orca:nativeChatText', oldOther],
    ['orca:harmony:page:main%3Apc:orca:pins:main:pc', '["pinned"]']
  ])
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key)
  })
  const readOther = () => workspacePageStorage('other', '/h/other').storage[key]
  try {
    initializeHarmonySettings(['main:pc', 'other'])
    expect(await shellStorage.getItem(key)).toBe(oldMain)
    expect(await shellStorage.getItem('orca:pins:main:pc')).toBeNull()
    expect(readOther()).toBe(oldOther)

    initializeHarmonySettings(['other', 'main:pc'])
    expect(await shellStorage.getItem(key)).toBe(oldMain)

    await shellStorage.setItem(key, '{"size":20}')
    expect(readOther()).toBe('{"size":20}')
    await shellStorage.removeItem(key)
    initializeHarmonySettings(['other', 'main:pc'])
    expect(await shellStorage.getItem(key)).toBeNull()
    expect(readOther()).toBeUndefined()
    expect(entries.get('orca:harmony:page:other:orca:nativeChatText')).toBe(oldOther)
  } finally {
    vi.unstubAllGlobals()
  }
})
