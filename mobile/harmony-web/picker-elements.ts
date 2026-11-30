export function node<T extends HTMLElement>(id: string, ctor: new () => T): T
export function node(id: string): HTMLElement
export function node(id: string, ctor: new () => HTMLElement = HTMLElement): HTMLElement {
  const element = document.getElementById(id)
  if (!(element instanceof ctor)) {
    throw new Error(`Missing ${id}`)
  }
  return element
}
