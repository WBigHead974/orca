// Linear prose is untrusted; terminal drafts carry only the selected issue’s stable identity/link fields.
export function buildLinearLaunchContextBlock(args: {
  identifier?: string
  url?: string
}): string | null {
  const identifier = args.identifier?.trim()
  const url = args.url?.trim()
  if (!identifier && !url) {
    return null
  }

  const lines = [identifier ? `Linked Linear issue: ${identifier}` : 'Linked Linear issue']
  if (url) {
    lines.push(url)
  }
  return lines.join('\n')
}
