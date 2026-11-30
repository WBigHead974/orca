import type { Appearance as NativeAppearance } from 'react-native'

type Scheme = 'light' | 'dark'
const system = window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<Parameters<typeof NativeAppearance.addChangeListener>[0]>()
let override: Scheme | undefined

function getColorScheme(): Scheme {
  return override ?? (system.matches ? 'dark' : 'light')
}

function publish(): void {
  const colorScheme = getColorScheme()
  for (const listener of listeners) {
    listener({ colorScheme })
  }
}

system.addEventListener('change', () => {
  if (!override) {
    publish()
  }
})

export const Appearance = {
  getColorScheme,
  setColorScheme(value) {
    override = value === 'light' || value === 'dark' ? value : undefined
    publish()
  },
  addChangeListener(listener) {
    listeners.add(listener)
    return {
      remove: () => {
        listeners.delete(listener)
      }
    }
  }
} satisfies typeof NativeAppearance
