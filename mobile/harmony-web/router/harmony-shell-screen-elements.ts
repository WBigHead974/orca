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

export function screenError(): HTMLParagraphElement {
  const node = paragraph('', 'error')
  node.setAttribute('role', 'alert')
  node.hidden = true
  return node
}
