export function paragraph(text: string, className = ''): HTMLParagraphElement {
  const node = document.createElement('p')
  node.textContent = text
  node.className = className
  return node
}

export function button(label: string, action: () => void): HTMLButtonElement {
  const node = document.createElement('button')
  node.type = 'button'
  node.className = 'secondary'
  node.textContent = label
  node.addEventListener('click', action)
  return node
}

export function status(text: string): HTMLParagraphElement {
  const node = paragraph(text, 'host-endpoint')
  node.setAttribute('role', 'status')
  return node
}

export function screenError(): HTMLParagraphElement {
  const node = paragraph('', 'error')
  node.setAttribute('role', 'alert')
  node.hidden = true
  return node
}

export function textField(
  id: string,
  text: string,
  props: Partial<HTMLInputElement>
): [HTMLLabelElement, HTMLInputElement] {
  const label = document.createElement('label')
  label.htmlFor = id
  label.textContent = text
  const input = document.createElement('input')
  input.id = id
  Object.assign(input, props)
  return [label, input]
}
