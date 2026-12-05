import { resourceManager } from '@kit.LocalizationKit'

const SHELL_ORIGIN = 'https://orca.app.local'
const MOBILE_ORIGIN = 'https://orca-mobile.app.local'
export const SHELL_PAGE_URL = `${SHELL_ORIGIN}/harmony/index.html`
const MOBILE_PAGE_URL = `${MOBILE_ORIGIN}/mobile/index.html`

export const PROXY_PERMISSION = '{"javascriptProxyPermission":{"urlPermissionList":' +
  '[{"scheme":"https","host":"orca.app.local","port":"","path":"/harmony/index.html"}]}}'

const SHELL_FILES = new Map<string, string>([
  ['/harmony.css', 'harmony.css'],
  ['/harmony.js', 'harmony.js'],
  ['/harmony-icon.png', 'harmony-icon.png'],
  ['/harmony-splash.png', 'harmony-splash.png'],
  ['/harmony-geist.woff2', 'harmony-geist.woff2']
])

const ASSET_NAME = /^\/assets\/[0-9a-f]{16}\.(?:js|css|png|jpg|jpeg|gif|webp|svg|woff2)$/
const SHELL_ASSET_NAME = /^\/harmony-assets\/[A-Z0-9]{8}\.(?:js|css|png|jpg|jpeg|gif|webp|svg|woff2)$/
const MIME_TYPES = new Map<string, string>([
  ['html', 'text/html'],
  ['js', 'text/javascript'],
  ['css', 'text/css'],
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['gif', 'image/gif'],
  ['webp', 'image/webp'],
  ['svg', 'image/svg+xml'],
  ['woff2', 'font/woff2']
])

const SHARED_CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'none'; object-src 'none'; " +
  "worker-src 'none'; form-action 'none'; base-uri 'none'"
const SHELL_CSP = `${SHARED_CSP}; frame-src ${MOBILE_ORIGIN}; frame-ancestors 'none'`
const MOBILE_CSP = `${SHARED_CSP}; frame-src 'self'; media-src blob:; frame-ancestors ${SHELL_ORIGIN}`

export function interceptNavigation(request: WebResourceRequest): boolean {
  const url = request.getRequestUrl()
  return request.isMainFrame() ? url !== SHELL_PAGE_URL : url !== MOBILE_PAGE_URL && url !== 'about:srcdoc'
}

export function servePackagedPage(
  resources: resourceManager.ResourceManager,
  request: WebResourceRequest
): WebResourceResponse {
  if (request.getRequestMethod() !== 'GET') {
    return missing()
  }
  const url = request.getRequestUrl()
  let file: string | undefined
  let contentPolicy: string | undefined
  if (url === SHELL_PAGE_URL && request.isMainFrame()) {
    file = 'index.html'
    contentPolicy = SHELL_CSP
  } else if (url === MOBILE_PAGE_URL && !request.isMainFrame()) {
    file = 'mobile/index.html'
    contentPolicy = MOBILE_CSP
  } else if (!request.isMainFrame()) {
    if (url.startsWith(`${SHELL_ORIGIN}/`)) {
      const path = url.slice(SHELL_ORIGIN.length)
      file = SHELL_FILES.get(path) ?? (SHELL_ASSET_NAME.test(path) ? path.slice(1) : undefined)
    } else if (url.startsWith(`${MOBILE_ORIGIN}/`)) {
      const path = url.slice(MOBILE_ORIGIN.length)
      if (path === '/page-channel.js' || ASSET_NAME.test(path)) {
        file = path.slice(1)
      }
    }
  }
  if (file === undefined) {
    return missing()
  }
  try {
    const bytes = resources.getRawFileContentSync(`orca/${file}`)
    const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    const headers: Header[] = [
      { headerKey: 'Cache-Control', headerValue: 'no-store' },
      { headerKey: 'X-Content-Type-Options', headerValue: 'nosniff' },
      { headerKey: 'Referrer-Policy', headerValue: 'no-referrer' }
    ]
    if (contentPolicy !== undefined) {
      headers.push({ headerKey: 'Content-Security-Policy', headerValue: contentPolicy })
    }
    const response = new WebResourceResponse()
    response.setResponseData(body)
    response.setResponseMimeType(MIME_TYPES.get(file.slice(file.lastIndexOf('.') + 1)) ?? 'application/octet-stream')
    response.setResponseCode(200)
    response.setReasonMessage('OK')
    response.setResponseHeader(headers)
    if (file.endsWith('.html') || file.endsWith('.js') || file.endsWith('.css')) {
      response.setResponseEncoding('utf-8')
    }
    return response
  } catch {
    return missing()
  }
}

function missing(): WebResourceResponse {
  const response = new WebResourceResponse()
  response.setResponseData('')
  response.setResponseMimeType('text/plain')
  response.setResponseCode(404)
  response.setReasonMessage('Not Found')
  return response
}
